import SwiftUI

struct MemoryView: View {
    var onOpenChat: () -> Void = {}
    @State private var model = MemoryViewModel()

    var body: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(alignment: .leading, spacing: MCTheme.Space.xl) {
                    header

                    if model.isLoading && model.isEmpty {
                        loadingState
                    } else if let error = model.errorMessage, model.isEmpty {
                        errorCard(error)
                    } else {
                        if model.partialFailure {
                            partialBanner
                        }
                        if model.isEmpty {
                            emptyHero
                            authorityNote
                        } else {
                            insightsSection
                            memoriesSection
                            timelineSection
                            peopleSection
                            authorityNote
                        }
                    }
                }
                .padding(.horizontal, MCTheme.Space.l)
                .padding(.top, MCTheme.Space.m)
                .padding(.bottom, MCTheme.Space.xxl)
            }
            .background(MCColor.page)
            .refreshable { await model.load(force: true) }
            .task { await model.load() }
            .onAppear {
                // Tab switches keep the view alive; honour the 30s TTL here.
                Task { await model.load() }
            }
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .principal) {
                    Text("记忆")
                        .font(.headline)
                }
            }
        }
    }

    // MARK: - Header

    private var header: some View {
        VStack(alignment: .leading, spacing: MCTheme.Space.xs) {
            Text("MEMORY")
                .font(.caption2.weight(.semibold))
                .tracking(1.8)
                .foregroundStyle(MCColor.accent)

            Text("我们的故事")
                .font(.system(.largeTitle, design: .serif))
                .foregroundStyle(MCColor.text)

            Text("她记住的关于你、关于你们一起经历的事。")
                .font(.callout)
                .foregroundStyle(MCColor.textMuted)
                .fixedSize(horizontal: false, vertical: true)

            HStack(spacing: MCTheme.Space.xs + MCTheme.Space.xxs) {
                if model.isLoading {
                    ProgressView()
                        .controlSize(.mini)
                }
                Text(syncText)
                    .font(.caption2)
                    .foregroundStyle(MCColor.textMuted)
            }
            .padding(.top, MCTheme.Space.xxs)
        }
    }

    private var syncText: String {
        guard let lastUpdated = model.lastUpdated else {
            return "由大肥鱼维护"
        }
        return "更新于 \(MemoryDate.clock(lastUpdated)) · 由大肥鱼维护"
    }

    // MARK: - Sections

    private var emptyHero: some View {
        VStack(alignment: .leading, spacing: MCTheme.Space.m) {
            ZStack {
                Circle()
                    .fill(MCColor.accent.opacity(0.12))
                    .frame(width: 64, height: 64)
                Image(systemName: "fish.fill")
                    .font(.system(size: 26, weight: .medium))
                    .foregroundStyle(MCColor.accent)
            }

            Text("她还没记住什么")
                .font(.system(.title3, design: .serif))
                .foregroundStyle(MCColor.text)

            Text("先从一句日常开始。聊得多了，关于你的事、你们一起经历的事，会慢慢出现在这里。")
                .font(.callout)
                .foregroundStyle(MCColor.textMuted)
                .fixedSize(horizontal: false, vertical: true)

            Button {
                onOpenChat()
            } label: {
                Text("去和她说句话")
                    .font(.callout.weight(.semibold))
                    .foregroundStyle(MCColor.accentContrast)
                    .padding(.horizontal, MCTheme.Space.l)
                    .padding(.vertical, MCTheme.Space.s)
                    .background(Capsule().fill(MCColor.accent))
            }
            .buttonStyle(PressableButtonStyle())
        }
        .padding(MCTheme.Space.l)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: MCTheme.Radius.m, style: .continuous)
                .fill(MCColor.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: MCTheme.Radius.m, style: .continuous)
                .stroke(MCColor.line, lineWidth: 0.5)
        )
    }

    private var insightsSection: some View {
        VStack(alignment: .leading, spacing: MCTheme.Space.m) {
            sectionHeader("关于你", count: model.insights.reduce(0) { $0 + $1.list.count })

            if model.insights.allSatisfy({ $0.list.isEmpty }) {
                emptyLine("她还在慢慢认识你。")
            } else {
                ForEach(model.insights) { person in
                    insightCard(person)
                }
            }
        }
    }

    private func insightCard(_ person: InsightPerson) -> some View {
        VStack(alignment: .leading, spacing: MCTheme.Space.s + MCTheme.Space.xxs) {
            HStack(alignment: .firstTextBaseline) {
                Text(person.name ?? "你")
                    .font(.headline)
                    .foregroundStyle(MCColor.text)
                Spacer(minLength: MCTheme.Space.s)
                Text("\(person.list.count) 条印象")
                    .font(.caption2)
                    .foregroundStyle(MCColor.textMuted)
            }

            ForEach(person.list.prefix(6), id: \.stableID) { item in
                HStack(alignment: .top, spacing: MCTheme.Space.s) {
                    Circle()
                        .fill(MCColor.accent.opacity(0.55))
                        .frame(width: 4, height: 4)
                        .padding(.top, 7)
                    Text(item.text)
                        .font(.callout)
                        .foregroundStyle(MCColor.text)
                        .fixedSize(horizontal: false, vertical: true)
                }
            }
        }
        .padding(MCTheme.Space.l)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: MCTheme.Radius.m, style: .continuous)
                .fill(MCColor.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: MCTheme.Radius.m, style: .continuous)
                .stroke(MCColor.line, lineWidth: 0.5)
        )
    }

    private var memoriesSection: some View {
        VStack(alignment: .leading, spacing: MCTheme.Space.m) {
            sectionHeader("最近记住的", count: model.memories.count)

            if model.memories.isEmpty {
                emptyLine("还没有形成长期记忆。聊得多了，她会自己记住。")
            } else {
                VStack(spacing: 0) {
                    ForEach(model.memories.indices, id: \.self) { index in
                        memoryRow(model.memories[index])
                        if index < model.memories.count - 1 {
                            Rectangle()
                                .fill(MCColor.line)
                                .frame(height: 0.5)
                                .padding(.leading, 52)
                        }
                    }
                }

                if model.memories.count >= 50 {
                    Text("已显示最近 50 条")
                        .font(.caption2)
                        .foregroundStyle(MCColor.textMuted)
                }
            }
        }
    }

    private func memoryRow(_ fact: MemoryFact) -> some View {
        HStack(alignment: .top, spacing: MCTheme.Space.m) {
            dateBlock(fact.at)

            VStack(alignment: .leading, spacing: MCTheme.Space.s) {
                Text(fact.text ?? "一条还没写下来的记忆")
                    .font(.callout)
                    .foregroundStyle(MCColor.text)
                    .fixedSize(horizontal: false, vertical: true)

                HStack(spacing: MCTheme.Space.xs) {
                    if let about = fact.aboutName, !about.isEmpty {
                        chip(about)
                    }
                    ForEach(fact.tags.prefix(2), id: \.self) { tag in
                        chip(tag)
                    }
                }
            }
        }
        .padding(.vertical, MCTheme.Space.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(memoryLabel(fact))
    }

    private func memoryLabel(_ fact: MemoryFact) -> String {
        var parts: [String] = []
        if let day = MemoryDate.text(fact.at) {
            parts.append(day)
        }
        if let about = fact.aboutName, !about.isEmpty {
            parts.append("关于\(about)")
        }
        parts.append(fact.text ?? "一条记忆")
        if !fact.tags.isEmpty {
            parts.append(fact.tags.prefix(2).joined(separator: "、"))
        }
        return parts.joined(separator: "，")
    }

    private func dateBlock(_ epoch: Double?) -> some View {
        VStack(spacing: 1) {
            if let parts = MemoryDate.dayParts(epoch) {
                Text(parts.day)
                    .font(.system(.title3, design: .serif))
                    .foregroundStyle(MCColor.text)
                Text(parts.month)
                    .font(.caption2)
                    .foregroundStyle(MCColor.textMuted)
            } else {
                Text("·")
                    .font(.title3)
                    .foregroundStyle(MCColor.textMuted)
            }
        }
        .frame(width: 36, alignment: .leading)
        .accessibilityHidden(true)
    }

    private var timelineSection: some View {
        VStack(alignment: .leading, spacing: MCTheme.Space.m) {
            sectionHeader("一起走过", count: model.timeline.count)

            if model.timeline.isEmpty {
                emptyLine("共同经历会在这里慢慢长出来。")
            } else {
                VStack(alignment: .leading, spacing: MCTheme.Space.l) {
                    ForEach(timelineGroups) { group in
                        VStack(alignment: .leading, spacing: MCTheme.Space.s) {
                            Text(group.title)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(MCColor.textMuted)

                            ForEach(group.entries, id: \.stableID) { entry in
                                timelineRow(entry)
                            }
                        }
                    }
                }
            }
        }
    }

    private struct TimelineGroup: Identifiable {
        let id: String
        let title: String
        let entries: [TimelineEntry]
    }

    private var timelineGroups: [TimelineGroup] {
        var order: [String] = []
        var titles: [String: String] = [:]
        var buckets: [String: [TimelineEntry]] = [:]

        for entry in model.timeline {
            let key = MemoryDate.monthKey(entry.at)
            if titles[key] == nil {
                order.append(key)
                titles[key] = MemoryDate.monthTitle(entry.at)
            }
            buckets[key, default: []].append(entry)
        }

        return order.map { key in
            TimelineGroup(id: key, title: titles[key] ?? "更早", entries: buckets[key] ?? [])
        }
    }

    private func timelineRow(_ entry: TimelineEntry) -> some View {
        HStack(alignment: .top, spacing: MCTheme.Space.m) {
            Circle()
                .fill(MCColor.accent)
                .frame(width: 7, height: 7)
                .padding(.top, 6)
                .accessibilityHidden(true)

            VStack(alignment: .leading, spacing: MCTheme.Space.xxs) {
                if let day = MemoryDate.text(entry.at) {
                    Text(day)
                        .font(.caption2)
                        .foregroundStyle(MCColor.textMuted)
                }
                Text(entry.text ?? "一条还没写下来的经历")
                    .font(.callout)
                    .foregroundStyle(MCColor.text)
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var peopleSection: some View {
        VStack(alignment: .leading, spacing: MCTheme.Space.m) {
            sectionHeader("人物", count: model.people.count)

            if model.people.isEmpty {
                emptyLine("人物墙还是空的。")
            } else {
                LazyVGrid(
                    columns: [GridItem(.adaptive(minimum: 150), spacing: MCTheme.Space.m)],
                    spacing: MCTheme.Space.m
                ) {
                    ForEach(sortedPeople) { person in
                        personCard(person)
                    }
                }
            }
        }
    }

    private var sortedPeople: [PersonOverview] {
        model.people.sorted { lhs, rhs in
            if (lhs.isOwner ?? false) != (rhs.isOwner ?? false) {
                return lhs.isOwner == true
            }
            return (lhs.interactions ?? 0) > (rhs.interactions ?? 0)
        }
    }

    private func personCard(_ person: PersonOverview) -> some View {
        VStack(alignment: .leading, spacing: MCTheme.Space.s) {
            HStack(spacing: MCTheme.Space.s) {
                ZStack {
                    Circle()
                        .fill(MCColor.accent.opacity(0.12))
                    Text(monogram(person))
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(MCColor.accent)
                }
                .frame(width: 28, height: 28)
                .accessibilityHidden(true)

                VStack(alignment: .leading, spacing: 1) {
                    Text(person.name ?? "有人")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(MCColor.text)
                        .lineLimit(1)
                    Text(relationship(person.closeness))
                        .font(.caption2)
                        .foregroundStyle(MCColor.textMuted)
                }

                Spacer(minLength: 0)

                if person.isOwner == true {
                    Text("你")
                        .font(.caption2.weight(.semibold))
                        .foregroundStyle(MCColor.accent)
                }
            }

            if let interactions = person.interactions {
                Text("互动 \(interactions) 次")
                    .font(.caption2)
                    .foregroundStyle(MCColor.textMuted)
            }
        }
        .padding(MCTheme.Space.m)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: MCTheme.Radius.m, style: .continuous)
                .fill(MCColor.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: MCTheme.Radius.m, style: .continuous)
                .stroke(MCColor.line, lineWidth: 0.5)
        )
        .accessibilityElement(children: .combine)
    }

    private func monogram(_ person: PersonOverview) -> String {
        guard let name = person.name, let first = name.first else { return "·" }
        return String(first)
    }

    private func relationship(_ closeness: Double?) -> String {
        guard let closeness else { return "认识的人" }
        if closeness < 10 { return "刚认识" }
        if closeness < 30 { return "渐渐熟悉" }
        if closeness < 60 { return "很熟了" }
        return "很重要的人"
    }

    private var authorityNote: some View {
        Text("记忆由大肥鱼维护，这里只做展示；修改与删除会逐项开放。")
            .font(.caption2)
            .foregroundStyle(MCColor.textMuted)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.top, MCTheme.Space.s)
    }

    // MARK: - States

    private var loadingState: some View {
        VStack(spacing: MCTheme.Space.m) {
            ForEach(0..<3, id: \.self) { _ in
                VStack(alignment: .leading, spacing: MCTheme.Space.s) {
                    RoundedRectangle(cornerRadius: 4)
                        .fill(MCColor.surfaceRaised)
                        .frame(width: 120, height: 12)
                    RoundedRectangle(cornerRadius: 4)
                        .fill(MCColor.surfaceRaised)
                        .frame(height: 10)
                    RoundedRectangle(cornerRadius: 4)
                        .fill(MCColor.surfaceRaised)
                        .frame(width: 200, height: 10)
                }
                .padding(MCTheme.Space.l)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(
                    RoundedRectangle(cornerRadius: MCTheme.Radius.m, style: .continuous)
                        .fill(MCColor.surface)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: MCTheme.Radius.m, style: .continuous)
                        .stroke(MCColor.line, lineWidth: 0.5)
                )
            }
        }
        .accessibilityLabel("正在读取记忆")
    }

    private func errorCard(_ message: String) -> some View {
        VStack(alignment: .leading, spacing: MCTheme.Space.m) {
            Text("暂时读不到记忆")
                .font(.headline)
                .foregroundStyle(MCColor.text)
            Text(message)
                .font(.callout)
                .foregroundStyle(MCColor.textMuted)
            Button {
                Task { await model.load(force: true) }
            } label: {
                Text("重试")
                    .font(.callout.weight(.semibold))
                    .foregroundStyle(MCColor.accentContrast)
                    .padding(.horizontal, MCTheme.Space.l)
                    .padding(.vertical, MCTheme.Space.s)
                    .background(Capsule().fill(MCColor.accent))
            }
            .buttonStyle(PressableButtonStyle())
        }
        .padding(MCTheme.Space.l)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: MCTheme.Radius.m, style: .continuous)
                .fill(MCColor.surface)
        )
        .overlay(
            RoundedRectangle(cornerRadius: MCTheme.Radius.m, style: .continuous)
                .stroke(MCColor.line, lineWidth: 0.5)
        )
    }

    private var partialBanner: some View {
        HStack(spacing: MCTheme.Space.s) {
            Image(systemName: "exclamationmark.circle")
                .font(.caption)
            Text("部分内容暂时没取到，下拉可以重试。")
                .font(.caption)
                .fixedSize(horizontal: false, vertical: true)
            Spacer(minLength: 0)
        }
        .foregroundStyle(MCColor.textMuted)
        .padding(.horizontal, MCTheme.Space.m)
        .padding(.vertical, MCTheme.Space.s)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            RoundedRectangle(cornerRadius: MCTheme.Radius.s, style: .continuous)
                .fill(MCColor.warning.opacity(0.12))
        )
    }

    private func sectionHeader(_ title: String, count: Int) -> some View {
        HStack(alignment: .firstTextBaseline) {
            Text(title)
                .font(.title3.weight(.semibold))
                .foregroundStyle(MCColor.text)
            Spacer(minLength: MCTheme.Space.s)
            if count > 0 {
                Text("\(count)")
                    .font(.caption)
                    .foregroundStyle(MCColor.textMuted)
            }
        }
    }

    private func emptyLine(_ text: String) -> some View {
        Text(text)
            .font(.callout)
            .foregroundStyle(MCColor.textMuted)
            .fixedSize(horizontal: false, vertical: true)
            .padding(.vertical, MCTheme.Space.xs)
    }

    private func chip(_ text: String) -> some View {
        Text(text)
            .font(.caption2)
            .foregroundStyle(MCColor.textMuted)
            .lineLimit(1)
            .padding(.horizontal, MCTheme.Space.s)
            .padding(.vertical, MCTheme.Space.xxs + 2)
            .background(Capsule().fill(MCColor.surfaceRaised))
            .overlay(Capsule().stroke(MCColor.line, lineWidth: 0.5))
    }
}

enum MemoryDate {
    private static let dayFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.dateFormat = "M月d日"
        return formatter
    }()

    private static let clockFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.dateFormat = "HH:mm"
        return formatter
    }()

    private static let dayNumberFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.dateFormat = "d"
        return formatter
    }()

    private static let shortMonthFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.dateFormat = "M月"
        return formatter
    }()

    private static let monthFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.dateFormat = "yyyy年M月"
        return formatter
    }()

    private static let monthKeyFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_Hans_CN")
        formatter.dateFormat = "yyyy-MM"
        return formatter
    }()

    static func text(_ epoch: Double?) -> String? {
        guard let date = date(epoch) else { return nil }
        if Calendar.current.isDateInToday(date) {
            return "今天 \(clockFormatter.string(from: date))"
        }
        return dayFormatter.string(from: date)
    }

    static func dayParts(_ epoch: Double?) -> (day: String, month: String)? {
        guard let date = date(epoch) else { return nil }
        return (
            dayNumberFormatter.string(from: date),
            shortMonthFormatter.string(from: date)
        )
    }

    static func monthKey(_ epoch: Double?) -> String {
        guard let date = date(epoch) else { return "unknown" }
        return monthKeyFormatter.string(from: date)
    }

    static func monthTitle(_ epoch: Double?) -> String {
        guard let date = date(epoch) else { return "更早" }
        return monthFormatter.string(from: date)
    }

    private static func date(_ epoch: Double?) -> Date? {
        guard let epoch else { return nil }
        let seconds = epoch > 1_000_000_000_000 ? epoch / 1000 : epoch
        return Date(timeIntervalSince1970: seconds)
    }

    static func clock(_ date: Date) -> String {
        clockFormatter.string(from: date)
    }
}
