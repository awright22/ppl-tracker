import SwiftUI
import WebKit

/// The PPL web page. It loads from GitHub Pages, so web updates arrive without
/// a new build; the page keeps itself for offline use.
@MainActor
final class Page: NSObject, ObservableObject {
    static let home = URL(string: "https://awright22.github.io/ppl-tracker/")!

    @Published var failed = false
    @Published var dark = false

    // Tests point the app at a copy of the page on the build machine.
    let url = ProcessInfo.processInfo.environment["PPL_URL"].flatMap(URL.init(string:)) ?? Page.home

    private(set) lazy var webView: WKWebView = {
        let config = WKWebViewConfiguration()
        config.limitsNavigationsToAppBoundDomains = url == Page.home
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = [] // the chime
        config.userContentController.addScriptMessageHandler(Bridge(page: self), contentWorld: .page, name: "ppl")

        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = self
        view.uiDelegate = self
        view.isInspectable = true // Safari on a Mac can debug it
        view.allowsLinkPreview = false
        view.backgroundColor = .black
        view.scrollView.contentInsetAdjustmentBehavior = .never // the page handles the notch
        if #available(iOS 26.0, *) { view.scrollView.topEdgeEffect.isHidden = true } // no blur over the header
        return view
    }()

    func load() {
        failed = false
        webView.load(URLRequest(url: url))
    }

    /// Tell the page to show an exercise (its alert was tapped).
    func open(exercise id: String) {
        webView.callAsyncJavaScript(
            "window.dispatchEvent(new CustomEvent('ppl-open-exercise', { detail: id }))",
            arguments: ["id": id], in: nil, in: .page
        )
    }
}

extension Page: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let target = action.request.url, action.targetFrame?.isMainFrame != false else { return .allow }
        if target.host() == url.host() || target.scheme == "about" { return .allow }
        await UIApplication.shared.open(target) // anything else belongs in Safari
        return .cancel
    }

    func webView(_ webView: WKWebView, createWebViewWith _: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures _: WKWindowFeatures) -> WKWebView? {
        if let target = action.request.url { UIApplication.shared.open(target) }
        return nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation _: WKNavigation!, withError error: Error) {
        let code = (error as NSError).code
        if code != NSURLErrorCancelled && code != 102 { failed = true } // 102: we cancelled it above
    }

    // iOS may drop the page while the app is in the background. The workout is saved as you go.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { load() }
}

struct WebView: UIViewRepresentable {
    let page: Page

    func makeUIView(context _: Context) -> WKWebView {
        RestTimers.shared.onOpen = { [weak page] id in page?.open(exercise: id) }
        page.load()
        return page.webView
    }

    func updateUIView(_: WKWebView, context _: Context) {}
}
