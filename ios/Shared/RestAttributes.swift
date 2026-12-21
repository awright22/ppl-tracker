import ActivityKit
import Foundation

/// What the lock screen countdown shows. Shared by the app and the widget.
struct RestAttributes: ActivityAttributes {
    struct Rest: Codable, Hashable, Identifiable {
        var id: String
        var label: String
        var start: Date
        var end: Date
    }

    struct ContentState: Codable, Hashable {
        var rests: [Rest] // soonest first
    }
}
