import SwiftUI

@main
struct PPLApp: App {
    @StateObject private var page = Page()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ZStack {
                WebView(page: page).ignoresSafeArea()
                if page.failed {
                    VStack(spacing: 16) {
                        Text("Couldn't load PPL").font(.headline)
                        Text("The first launch needs a connection. After that it works offline.")
                            .font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                        Button("Try again") { page.load() }.buttonStyle(.borderedProminent)
                    }
                    .padding(32)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color(.systemBackground))
                }
            }
            .preferredColorScheme(page.dark ? .dark : .light) // status bar text follows the app's theme
        }
        .onChange(of: phase) { _, now in
            guard now == .active else { return }
            RestTimers.shared.clearDelivered()
            if page.failed { page.load() } // maybe there's a connection now
        }
    }
}
