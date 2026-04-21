@echo off
REM Set up Python virtual environment for Wall Go training on Windows.
REM Usage: from the training/ directory, run:  setup.bat
REM
REM Prefers Python 3.12 (rock-solid torch + CUDA support). Falls back to
REM 3.13 / 3.11. Refuses 3.14 by default because several torch builds fail
REM to init DLLs on it; override with  setup.bat --allow-314  at your own
REM risk. Install 3.12 with any of:
REM   winget install -e --id Python.Python.3.12
REM   scoop bucket add versions && scoop install versions/python312
REM   https://www.python.org/downloads/release/python-3120/

setlocal enabledelayedexpansion

set "VENV_DIR=.venv"
REM Pin torch to a pre-regression Windows build.
REM Every torch >= 2.9.0 on Windows fails at c10.dll init with
REM WinError 1114. Upstream bug, not a CUDA / driver / VC++ issue:
REM   https://github.com/pytorch/pytorch/issues/166628
REM Reinstalling VC++, changing CUDA, updating driver — none fix it.
REM 2.5.1+cu124 is pre-regression and verified on RTX 4070 / 566.07.
set "TORCH_CUDA_INDEX=https://download.pytorch.org/whl/cu124"
set "TORCH_SPEC=torch==2.5.1"

set "ALLOW_314=0"
if /I "%~1"=="--allow-314" set "ALLOW_314=1"

echo.
echo === Wall Go training setup (Windows) ===
echo.

REM --- find a working Python, preferring 3.12 > 3.13 > 3.11 ---------------
REM The `py` launcher may be on PATH but have nothing registered, so we
REM actually invoke each candidate to confirm it runs.
set "PY_CMD="
for %%C in ("py -3.12" "py -3.13" "py -3.11" "py -3" "python" "python3") do (
    if "!PY_CMD!"=="" (
        %%~C --version >nul 2>&1 && set "PY_CMD=%%~C"
    )
)
if "%PY_CMD%"=="" (
    echo ERROR: no working Python found on PATH.
    echo Install Python 3.12 with one of:
    echo   winget install -e --id Python.Python.3.12
    echo   scoop bucket add versions ^&^& scoop install versions/python312
    exit /b 1
)

echo Using Python: %PY_CMD%
for /f "tokens=*" %%V in ('%PY_CMD% --version 2^>^&1') do set "PY_VERSION=%%V"
echo %PY_VERSION%

REM --- refuse 3.14 unless explicitly overridden ---------------------------
echo %PY_VERSION% | findstr /C:"3.14" >nul
if not errorlevel 1 (
    if "%ALLOW_314%"=="0" (
        echo.
        echo ERROR: Python 3.14 detected. We pin torch==2.5.1+cu124 ^(the
        echo only Windows build verified working on this machine^), and
        echo torch 2.5.1 has no 3.14 wheels. Newer torch builds ^(2.9.1,
        echo 2.11.0^) fail at c10.dll init on this driver.
        echo.
        echo Install Python 3.12 and rerun this script:
        echo   winget install -e --id Python.Python.3.12
        echo   ^(or^) scoop bucket add versions ^&^& scoop install versions/python312
        echo.
        echo Then delete the old venv and rerun:
        echo   rmdir /s /q .venv
        echo   setup.bat
        echo.
        echo To try 3.14 anyway ^(likely to fail at verification^):
        echo   setup.bat --allow-314
        exit /b 1
    )
    echo WARNING: proceeding on Python 3.14 because --allow-314 was passed.
    echo Torch DLL init has been observed to fail on this build.
)

REM --- refuse to reuse a venv built with a different Python ---------------
if exist "%VENV_DIR%\pyvenv.cfg" (
    findstr /C:"%PY_VERSION%" "%VENV_DIR%\pyvenv.cfg" >nul
    if errorlevel 1 (
        echo.
        echo Existing %VENV_DIR% was built with a different Python. Removing it.
        rmdir /s /q "%VENV_DIR%"
    )
)

REM --- create venv ---------------------------------------------------------
if not exist "%VENV_DIR%" (
    echo Creating virtual environment in %VENV_DIR% ...
    %PY_CMD% -m venv "%VENV_DIR%"
    if errorlevel 1 (
        echo ERROR: venv creation failed.
        exit /b 1
    )
) else (
    echo Virtual environment already exists, reusing.
)

call "%VENV_DIR%\Scripts\activate.bat"
if errorlevel 1 (
    echo ERROR: could not activate venv.
    exit /b 1
)

echo.
echo Upgrading pip ...
python -m pip install --upgrade pip
if errorlevel 1 exit /b 1

REM --- install CUDA torch FIRST so requirements.txt doesn't pull CPU-only -
echo.
echo Installing PyTorch %TORCH_SPEC% (CUDA 12.4 build) from %TORCH_CUDA_INDEX% ...
echo ~2.5 GB download, takes several minutes.
echo.
pip install %TORCH_SPEC% --index-url %TORCH_CUDA_INDEX%
if errorlevel 1 (
    echo.
    echo ERROR: torch install failed. No cu126 wheel for this Python version.
    echo Install Python 3.12 and rerun.
    exit /b 1
)

echo.
echo Installing remaining requirements ...
pip install -r requirements.txt
if errorlevel 1 exit /b 1

REM --- verify torch can actually import and see the GPU -------------------
echo.
echo Verifying CUDA availability ...
python -c "import torch; print('torch', torch.__version__); print('cuda available:', torch.cuda.is_available()); print('device:', torch.cuda.get_device_name(0) if torch.cuda.is_available() else 'CPU only')"
if errorlevel 1 (
    echo.
    echo ERROR: torch imported but verification failed.
    echo If the traceback shows "WinError 1114" on c10.dll, your Python
    echo build is incompatible. Install Python 3.12 and rerun.
    exit /b 1
)

echo.
echo === Done ===
echo.
echo Activate the venv in future sessions with ONE of:
echo   cmd:         .venv\Scripts\activate.bat
echo   PowerShell:  .venv\Scripts\Activate.ps1
echo   Git Bash:    source .venv/Scripts/activate
echo.
echo If PowerShell rejects Activate.ps1 with "cannot be loaded because
echo running scripts is disabled", run once:
echo   Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
echo.
echo Then run:
echo   python -m pytest tests/ -v          # 77 tests, verifies rules
echo   python main.py --num-iters 10       # ~1.5-2 h smoke test on RTX 4070
echo   python main.py                      # full training, ~1.5-2 days
echo.

endlocal
