import UIKit
import WebKit

/// Requests from the page (workout-pwa/src/native.js). Each gets an answer.
@MainActor
final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    private weak var page: Page?
    init(page: Page) { self.page = page }

    struct Request: Decodable {
        var type: String
        var on: Bool?
        var timers: [Timer]?
        var lifts: [Health.Lift]?

        struct Timer: Decodable {
            var id: String
            var label: String
            var start: Double // milliseconds, as JavaScript counts
            var until: Double
        }
    }

    func userContentController(_: WKUserContentController, didReceive message: WKScriptMessage) async -> (Any?, String?) {
        guard message.frameInfo.isMainFrame,
              JSONSerialization.isValidJSONObject(message.body),
              let data = try? JSONSerialization.data(withJSONObject: message.body),
              let request = try? JSONDecoder().decode(Request.self, from: data)
        else { return (nil, "bad request") }
        do {
            return (try await answer(request), nil)
        } catch {
            return (nil, error.localizedDescription)
        }
    }

    private func answer(_ request: Request) async throws -> Any? {
        switch request.type {
        case "info":
            return ["alertsBlocked": await RestTimers.shared.blocked()]
        case "awake":
            UIApplication.shared.isIdleTimerDisabled = request.on ?? false
            return true
        case "theme":
            page?.dark = request.on ?? false
            return true
        case "timers":
            RestTimers.shared.replace((request.timers ?? []).map {
                .init(id: $0.id, label: $0.label, start: Date(ms: $0.start), end: Date(ms: $0.until))
            })
            return true
        case "healthSave":
            return try await Health.shared.save(request.lifts ?? [])
        case "healthFind":
            return try await Health.shared.find(request.lifts ?? [])
        default:
            throw Problem.unknownRequest
        }
    }

    enum Problem: LocalizedError {
        case unknownRequest
        var errorDescription: String? { "This needs a newer version of the app" }
    }
}

extension Date {
    init(ms: Double) { self.init(timeIntervalSince1970: ms / 1000) }
}
