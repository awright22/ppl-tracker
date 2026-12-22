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
