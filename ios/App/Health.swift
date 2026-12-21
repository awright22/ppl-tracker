import HealthKit

/// Saves finished lifts to Apple Health, and finds which are already there.
@MainActor
final class Health {
    static let shared = Health()
    private let store = HKHealthStore()

    struct Lift: Decodable {
        var id: String
        var name: String
        var start: Double // milliseconds
        var minutes: Double
        var calories: Double
        var functional: Bool

        var interval: DateInterval { DateInterval(start: Date(ms: start), duration: max(1, minutes) * 60) }
    }

    enum Problem: LocalizedError {
        case notAllowed
        var errorDescription: String? { "Allow PPL in the Health app: your picture → Apps → PPL" }
    }

    private func authorize() async throws {
        let workout = HKObjectType.workoutType()
        try await store.requestAuthorization(toShare: [workout, HKQuantityType(.activeEnergyBurned)], read: [workout])
        if store.authorizationStatus(for: workout) != .sharingAuthorized { throw Problem.notAllowed }
    }

    /// Every workout around these lifts, whichever app or watch recorded it.
    private func workouts(around lifts: [Lift]) async throws -> [HKWorkout] {
        guard let from = lifts.map(\.interval.start).min(), let to = lifts.map(\.interval.end).max() else { return [] }
        let day: TimeInterval = 24 * 3600
        let range = HKQuery.predicateForSamples(withStart: from - day, end: to + day)
        return try await HKSampleQueryDescriptor(predicates: [.workout(range)], sortDescriptors: []).result(for: store)
    }

    /// Same workout: they share at least half of the shorter one's time.
    nonisolated static func same(_ a: DateInterval, _ b: DateInterval) -> Bool {
        guard let shared = a.intersection(with: b)?.duration else { return false }
        return shared > 0 && shared >= min(a.duration, b.duration) / 2
    }

    /// `found`: ids already in Health. `readable`: false if Health showed no workouts
    /// at all, which is also what a refused permission looks like.
    func find(_ lifts: [Lift]) async throws -> [String: Any] {
        try await authorize()
        let known = try await workouts(around: lifts)
        let found = lifts.filter { lift in known.contains { Health.same(lift.interval, DateInterval(start: $0.startDate, end: $0.endDate)) } }
        return ["found": found.map(\.id), "readable": !known.isEmpty]
    }

    /// Ids now in Health. One recorded by something else (the old shortcut, a
    /// watch) is left alone; one of ours is replaced, so a reopened workout updates.
    func save(_ lifts: [Lift]) async throws -> [String] {
        try await authorize()
        let others = try await workouts(around: lifts)
            .filter { $0.sourceRevision.source != HKSource.default() }
            .map { DateInterval(start: $0.startDate, end: $0.endDate) }
        var done: [String] = []
        for lift in lifts {
            if !others.contains(where: { Health.same(lift.interval, $0) }) { try await write(lift) }
            done.append(lift.id)
        }
        return done
    }

    private func write(_ lift: Lift) async throws {
        let config = HKWorkoutConfiguration()
        config.activityType = lift.functional ? .functionalStrengthTraining : .traditionalStrengthTraining
        config.locationType = .indoor
        let time = lift.interval
        // Health keeps one sample per sync identifier: the highest version.
        func tag(_ suffix: String) -> [String: Any] {
            [HKMetadataKeySyncIdentifier: "ppl-\(lift.id)\(suffix)", HKMetadataKeySyncVersion: Int(Date().timeIntervalSince1970)]
        }
        let builder = HKWorkoutBuilder(healthStore: store, configuration: config, device: .local())
        try await builder.beginCollection(at: time.start)
        if lift.calories > 0, store.authorizationStatus(for: HKQuantityType(.activeEnergyBurned)) == .sharingAuthorized {
            let energy = HKQuantity(unit: .kilocalorie(), doubleValue: lift.calories)
            try await builder.addSamples([
                HKQuantitySample(type: HKQuantityType(.activeEnergyBurned), quantity: energy, start: time.start, end: time.end, metadata: tag("-energy")),
            ])
        }
        try await builder.addMetadata(tag("").merging([HKMetadataKeyWorkoutBrandName: lift.name]) { a, _ in a })
        try await builder.endCollection(at: time.end)
        try await builder.finishWorkout()
    }
}
