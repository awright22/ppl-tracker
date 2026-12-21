import ActivityKit
import SwiftUI
import WidgetKit

@main
struct RestWidgets: WidgetBundle {
    var body: some Widget { RestCountdown() }
}

private let lime = Color(red: 0.64, green: 0.90, blue: 0.21)

struct RestCountdown: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RestAttributes.self) { context in
            VStack(spacing: 12) {
                ForEach(context.state.rests.prefix(3)) { RestRow(rest: $0) }
            }
            .padding(16)
            .activityBackgroundTint(.black)
            .activitySystemActionForegroundColor(lime)
        } dynamicIsland: { context in
            DynamicIsland {
                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        ForEach(context.state.rests.prefix(2)) { RestRow(rest: $0) }
                    }
                }
            } compactLeading: {
                Image(systemName: "dumbbell.fill").foregroundStyle(lime)
            } compactTrailing: {
                Clock(rest: context.state.rests.first).frame(width: 44)
            } minimal: {
                Clock(rest: context.state.rests.first).font(.caption2)
            }
            .keylineTint(lime)
        }
    }
}

private struct RestRow: View {
    let rest: RestAttributes.Rest

    var body: some View {
        let done = rest.end <= .now
        VStack(spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(done ? "Rest done · \(rest.label)" : rest.label)
                    .font(.subheadline.weight(.semibold))
                    .foregroundStyle(done ? lime : .white)
                    .lineLimit(1)
                Spacer(minLength: 12)
                if !done { Clock(rest: rest).font(.title2.bold()).frame(width: 72) }
            }
            if !done {
                ProgressView(timerInterval: rest.start...rest.end, countsDown: true) { EmptyView() } currentValueLabel: { EmptyView() }
                    .tint(lime)
            }
        }
    }
}

/// A countdown iOS ticks by itself.
private struct Clock: View {
    let rest: RestAttributes.Rest?

    var body: some View {
        if let rest, rest.end > .now {
            Text(timerInterval: rest.start...rest.end, countsDown: true)
                .monospacedDigit()
                .multilineTextAlignment(.trailing)
                .foregroundStyle(lime)
        } else {
            Image(systemName: "checkmark").foregroundStyle(lime)
        }
    }
}
