import ActivityKit
import UserNotifications

/// Rest timers outside the app: an alert as each ends, and the lock screen
/// countdown. iOS runs both, so they work while the app is frozen or closed.
@MainActor
final class RestTimers: NSObject, UNUserNotificationCenterDelegate {
    static let shared = RestTimers()
    var onOpen: ((String) -> Void)?

    private let center = UNUserNotificationCenter.current()
    private var last: Task<Void, Never>?

    override private init() {
        super.init()
        center.delegate = self
        replace([]) // clear a countdown left by a force-quit; the page re-sends what's running
    }

    /// Make these the only timers. Calls run in order, one at a time.
    func replace(_ rests: [RestAttributes.Rest]) {
        let previous = last
        last = Task {
            await previous?.value
            let now = Date()
            let running = rests.filter { $0.end > now }.sorted { $0.end < $1.end }.map { rest in
                var rest = rest
                rest.start = min(rest.start, now) // +15 can put it in the future
                return rest
            }
            await showCountdown(running)
            await scheduleAlerts(running)
        }
    }

    func settled() async { await last?.value }

    func blocked() async -> Bool {
        await center.notificationSettings().authorizationStatus == .denied
    }

    func clearDelivered() { center.removeAllDeliveredNotifications() }

    private func alertName(_ rest: RestAttributes.Rest) -> String { "rest-\(rest.id)" }

    private func scheduleAlerts(_ rests: [RestAttributes.Rest]) async {
        // Only the ones that are gone. iOS removes in its own time, so clearing
        // everything first can also wipe the alert added right after; adding
        // one with the same name replaces it.
        let keep = Set(rests.map(alertName))
        let gone = await center.pendingNotificationRequests().map(\.identifier).filter { !keep.contains($0) }
        if !gone.isEmpty { center.removePendingNotificationRequests(withIdentifiers: gone) }
        guard !rests.isEmpty else { return }
        // Asks once, at the first timer.
        guard (try? await center.requestAuthorization(options: [.alert, .sound])) == true else { return }
        for rest in rests {
            let wait = rest.end.timeIntervalSinceNow
            guard wait > 0 else { continue }
            let content = UNMutableNotificationContent()
            content.title = "Rest done"
            content.body = rest.label
            content.sound = .default
            content.userInfo = ["exercise": rest.id]
            let trigger = UNTimeIntervalNotificationTrigger(timeInterval: wait, repeats: false)
            try? await center.add(UNNotificationRequest(identifier: alertName(rest), content: content, trigger: trigger))
        }
    }

    private func showCountdown(_ rests: [RestAttributes.Rest]) async {
        let shown = Activity<RestAttributes>.activities
        guard let first = rests.first else {
            for activity in shown { await activity.end(nil, dismissalPolicy: .immediate) }
            return
        }
        // At the stale date iOS redraws it, which turns the countdown into "Rest done".
        let content = ActivityContent(state: RestAttributes.ContentState(rests: rests), staleDate: first.end)
        if let activity = shown.first(where: { $0.activityState == .active || $0.activityState == .stale }) {
            await activity.update(content)
        } else if ActivityAuthorizationInfo().areActivitiesEnabled {
            _ = try? Activity.request(attributes: RestAttributes(), content: content)
        }
    }

    // On screen, the page chimes and shows it itself.
    nonisolated func userNotificationCenter(_: UNUserNotificationCenter, willPresent _: UNNotification) async -> UNNotificationPresentationOptions { [] }

    nonisolated func userNotificationCenter(_: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        guard let id = response.notification.request.content.userInfo["exercise"] as? String else { return }
        await MainActor.run { onOpen?(id) }
    }
}
