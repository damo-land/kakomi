import UIKit
import Capacitor

/// The app's root view controller (set as the custom class in Main.storyboard).
/// Turns on the iOS edge swipe for back and forward through the web view's
/// history, so a pushed screen (another player's profile, rules, join) can be
/// left with the system gesture as well as the in-page back link.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        super.capacitorDidLoad()
        webView?.allowsBackForwardNavigationGestures = true
    }
}
