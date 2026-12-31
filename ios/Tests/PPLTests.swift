import ActivityKit
import WebKit
import XCTest
@testable import PPL

@MainActor
final class PPLTests: XCTestCase {
    /// The live page, set up exactly as on the phone: it loads, can keep itself
    /// for offline use, and can reach the native side.
    func testLivePageAndBridge() async throws {
        let page = Page()
        XCTAssertEqual(page.url, Page.home, "run without PPL_URL")
        page.load()
        let web = page.webView
        func js(_ code: String) async throws -> Any? { try await web.callAsyncJavaScript(code, contentWorld: .page) }

        // A fresh simulator can be without a network for a while. The app then
        // shows "Try again", so do what a person would.
        var loaded = false
        for second in 0..<180 where !loaded {
            try await Task.sleep(for: .seconds(1))
            if page.failed { print("no connection after \(second)s, trying again"); page.load() }
            loaded = (try? await js("return document.querySelectorAll('button').length > 3")) as? Bool ?? false
        }
        XCTAssertTrue(loaded, "page loads (at \(web.url?.absoluteString ?? "nothing"), loading: \(web.isLoading))")
        let workers = try await js("return 'serviceWorker' in navigator && !!(await navigator.serviceWorker.ready).active") as? Bool
        XCTAssertEqual(workers, true, "works offline")
        let info = try await js("return await window.webkit.messageHandlers.ppl.postMessage({ type: 'info' })") as? [String: Any]
        XCTAssertEqual(info?["alertsBlocked"] as? Bool, false)
        let unknown = try await js("try { await window.webkit.messageHandlers.ppl.postMessage({ type: 'nope' }) } catch (e) { return String(e.message || e) }") as? String
        XCTAssertEqual(unknown?.contains("newer version"), true, unknown ?? "nil")
        let garbage = try await js("try { await window.webkit.messageHandlers.ppl.postMessage(5) } catch (e) { return String(e.message || e) }") as? String
        XCTAssertEqual(garbage?.contains("bad request"), true, garbage ?? "nil")
    }

    /// The page starts the chime by itself when a rest ends, with no tap: see
    /// playChime in ppl-workout-tracker.jsx. The page here reports in its title,
    /// because running JavaScript from Swift would count as a tap.
    func testChimeNeedsNoTap() async throws {
        let window = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.windows.first }.first)
        func startsAlone(_ change: (WKWebViewConfiguration) -> Void) async throws -> String {
            let config = Page().webView.configuration
            config.limitsNavigationsToAppBoundDomains = false
            change(config)
            let web = WKWebView(frame: window.bounds, configuration: config)
            window.addSubview(web)
            defer { web.removeFromSuperview() }
            web.loadHTMLString("""
            <script>
              const c = new AudioContext()
              setTimeout(() => { document.title ||= "stuck " + c.state }, 10000)
              c.resume().then(() => { document.title ||= c.state }, (e) => { document.title ||= "error " + e })
            </script>
            """, baseURL: nil)
            for _ in 0..<60 {
                try await Task.sleep(for: .seconds(1))
                if let title = web.title, !title.isEmpty { return title }
            }
            return "no answer"
        }
        let app = try await startsAlone { _ in }
        XCTAssertEqual(app, "running", "as the app is set up")
        let strict = try await startsAlone { $0.mediaTypesRequiringUserActionForPlayback = .all }
        XCTAssertNotEqual(strict, "running", "otherwise this test proves nothing")
        print("Test Case chime: app \(app), strict \(strict)")
    }

    func testSameWorkout() {
        let nine = Date(timeIntervalSince1970: 1_000_000)
        func span(_ from: Double, _ minutes: Double) -> DateInterval { .init(start: nine + from * 60, duration: minutes * 60) }
        XCTAssertTrue(Health.same(span(0, 60), span(0.5, 60)), "logged to the minute by the shortcut")
        XCTAssertTrue(Health.same(span(0, 60), span(-5, 75)), "a watch started early")
        XCTAssertFalse(Health.same(span(0, 60), span(-10, 15)), "the walk there")
        XCTAssertFalse(Health.same(span(0, 60), span(60, 60)), "back to back")
        XCTAssertFalse(Health.same(span(0, 60), span(600, 60)))
    }
}
