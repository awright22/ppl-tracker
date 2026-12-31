import XCTest

/// A workout from start to finish on the simulator, with the page served by the
/// build machine: lock screen countdown, alert, Apple Health.
final class PPLUITests: XCTestCase {
    private let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

    private func shot(_ name: String) {
        // Taken by host.py: the simulator's own screenshots time out on build machines.
        var request = URLRequest(url: URL(string: "http://localhost:8123/")!.appending(path: name))
        request.httpMethod = "POST"
        let done = XCTestExpectation(description: name)
        URLSession.shared.dataTask(with: request) { _, _, _ in done.fulfill() }.resume()
        _ = XCTWaiter.wait(for: [done], timeout: 40) // a slow picture isn't a failed test
    }

    private func pause(_ seconds: TimeInterval) { _ = XCTWaiter.wait(for: [expectation(description: "pause")], timeout: seconds) }

    override func tearDown() {
        if testRun?.hasSucceeded == false { shot("9 where it failed") }
    }

    func testWorkout() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchEnvironment["PPL_URL"] = "http://localhost:8123/"
        app.launch()
        let web = app.webViews.firstMatch

        let start = web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Start '")).firstMatch
        XCTAssertTrue(start.waitForExistence(timeout: 60), "home screen")
        shot("1 home")
        start.tap()

        let log = web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Log set' OR label BEGINSWITH 'Log an'")).firstMatch
        XCTAssertTrue(log.waitForExistence(timeout: 10), "logging screen")
        log.tap()

        let allow = springboard.buttons["Allow"]
        XCTAssertTrue(allow.waitForExistence(timeout: 10), "asks to send alerts")
        allow.tap()
        shot("2 rest running")

        // Shorten the rest, but leave time to lock the phone: simulators are slow.
        let less = web.buttons["−15"].firstMatch
        XCTAssertTrue(less.waitForExistence(timeout: 5))
        for _ in 0..<2 { less.tap() }
        pause(1)

        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        pause(2)
        XCUIDevice.shared.press(.home) // wakes it to the lock screen
        shot("3 lock screen, counting")

        // The alert, not the countdown, which reads "Rest done · DB Bench Press".
        let alert = springboard.descendants(matching: .any)
            .matching(NSPredicate(format: "label CONTAINS 'Rest done' AND NOT label CONTAINS 'Rest done ·'")).firstMatch
        let rang = alert.waitForExistence(timeout: 120)
        shot("4 lock screen, done")
        if !rang { print(springboard.debugDescription) }
        XCTAssertTrue(rang, "alert on the lock screen")

        app.activate()
        pause(2)
        let finish = web.buttons["Finish"].firstMatch
        XCTAssertTrue(finish.waitForExistence(timeout: 15))
        // Finish asks "Sure?" for 3.6 seconds, which a slow simulator can miss, so
        // tap the same spot twice in a row, and again if that was still too slow.
        // A point on the screen, not the button: its name changes to "Sure?".
        let spot = app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: finish.frame.midX, dy: finish.frame.midY))
        let all = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Turn On All'")).firstMatch
        var asked = false
        for _ in 0..<4 where !asked {
            spot.tap()
            spot.tap()
            asked = all.waitForExistence(timeout: 25)
        }
        XCTAssertTrue(asked, "asks for Apple Health")
        shot("5 health permission")
        all.tap()
        app.buttons["Allow"].firstMatch.tap()
        // "Added to Apple Health" shows for 3 seconds, which a slow simulator can
        // miss. So have PPL look in Health itself: its card goes away only if the
        // workout is there.
        let added = web.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Added to Apple Health'")).firstMatch
        print("Test Case saw the message: \(added.waitForExistence(timeout: 30))")
        shot("6 finished")
        let card = web.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Any workouts missing'")).firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 10), "offers to check Health")
        card.tap()
        let gone = expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: card)
        let found = XCTWaiter.wait(for: [gone], timeout: 60) == .completed
        shot("7 checked Health")
        XCTAssertTrue(found, "Health has the workout")
        XCTAssertFalse(web.staticTexts.matching(NSPredicate(format: "label CONTAINS 'not in Apple Health'")).firstMatch.exists, "and PPL says so")
    }
}
