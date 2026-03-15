#!/usr/bin/env bash
# Set up Python virtual environment for Wall Go training.
# Usage: cd training && bash setup.sh

set -e

VENV_DIR=".venv"

if [ ! -d "$VENV_DIR" ]; then
    echo "Creating virtual environment..."
    python3 -m venv "$VENV_DIR"
fi

echo "Activating virtual environment..."
source "$VENV_DIR/bin/activate"

echo "Installing dependencies..."
pip install --upgrade pip
pip install -r requirements.txt

echo ""
echo "Done! Activate with:"
echo "  source $VENV_DIR/bin/activate"
echo ""
echo "Then run:"
echo "  python -m pytest tests/ -v          # run tests"
echo "  python main.py --num-iters 10       # quick training test"
echo "  python main.py                      # full training (200 iters)"
