package app.daftar.timecard;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

public class CapWorkerLogicTest {

    private static CapWorkerLogic.EntryInput open(String id, String empId, String date, String start) {
        return new CapWorkerLogic.EntryInput(id, empId, date, start, "", false);
    }

    private static CapWorkerLogic.SnapshotInput input(double capHrs, String remindAt,
                                                      List<CapWorkerLogic.EntryInput> entries) {
        Map<String, String> names = new HashMap<>();
        names.put("emp1", "Alice");
        names.put("emp2", "Bob");
        return new CapWorkerLogic.SnapshotInput(capHrs, remindAt, "", "", "", "", names, entries);
    }

    private static CapWorkerLogic.SnapshotInput input(double capHrs, String remindAt,
                                                      CapWorkerLogic.EntryInput... entries) {
        return input(capHrs, remindAt, Arrays.asList(entries));
    }

    @Test
    public void overCapEntryClosesAtStartPlusCapAndIsExcludedFromOnClock() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(8, "", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 17, 0));

        assertEquals(1, result.closures.size());
        assertEquals("e1", result.closures.get(0).id);
        assertEquals("16:00", result.closures.get(0).end);
        assertTrue(result.onClock.isEmpty());
    }

    @Test
    public void underCapOpenEntryIsOnClockWithSinceStart() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(8, "", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 12, 0));

        assertTrue(result.closures.isEmpty());
        assertEquals(1, result.onClock.size());
        assertEquals("Alice", result.onClock.get(0).name);
        assertEquals("08:00", result.onClock.get(0).since);
    }

    @Test
    public void capZeroNeverCloses() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 23, 0));

        assertTrue(result.closures.isEmpty());
        assertEquals(1, result.onClock.size());
    }

    @Test
    public void cap24NeverClosesAtBoundary() {
        // Age exactly 1440 minutes: not over a 24h cap, and exactly at the live window edge.
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(24, "", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 3, 8, 0));

        assertTrue(result.closures.isEmpty());
        assertEquals(1, result.onClock.size());
    }

    @Test
    public void cap2399Closes() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(23.99, "", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 3, 8, 0));

        assertEquals(1, result.closures.size());
        // round(23.99 * 60) = 1439 minutes after 08:00.
        assertEquals("07:59", result.closures.get(0).end);
        assertTrue(result.onClock.isEmpty());
    }

    @Test
    public void ageExactlyAtCapDoesNotClose() {
        // Closure rule is a strict >: age == cap*60 stays on the clock.
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(8, "", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 16, 0));

        assertTrue(result.closures.isEmpty());
        assertEquals(1, result.onClock.size());
        assertEquals("Alice", result.onClock.get(0).name);
        assertEquals("08:00", result.onClock.get(0).since);
    }

    @Test
    public void entriesWithEndHoursOrEmptyStartAreSkipped() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(8, "",
                new CapWorkerLogic.EntryInput("e1", "emp1", "2026-03-02", "08:00", "12:00", false),
                new CapWorkerLogic.EntryInput("e2", "emp1", "2026-03-02", "08:00", "", true),
                new CapWorkerLogic.EntryInput("e3", "emp1", "2026-03-02", "", "", false)),
            LocalDateTime.of(2026, 3, 2, 12, 0));

        assertTrue(result.closures.isEmpty());
        assertTrue(result.onClock.isEmpty());
    }

    @Test
    public void unparseableDateOrStartAreSkipped() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(8, "",
                open("e1", "emp1", "not-a-date", "08:00"),
                open("e2", "emp1", "2026-03-02", "99:99"),
                open("e3", "emp1", "2026-03-02", "bogus")),
            LocalDateTime.of(2026, 3, 2, 12, 0));

        assertTrue(result.closures.isEmpty());
        assertTrue(result.onClock.isEmpty());
    }

    @Test
    public void unknownEmployeeGetsQuestionMarkName() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(8, "", open("e1", "nobody", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 12, 0));

        assertEquals(1, result.onClock.size());
        assertEquals("?", result.onClock.get(0).name);
    }

    @Test
    public void ageOverLiveWindowIsNeitherClosureNorOnClock() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 3, 8, 1));

        assertTrue(result.closures.isEmpty());
        assertTrue(result.onClock.isEmpty());
    }

    @Test
    public void ageExactlyLiveWindowIsOnClock() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 3, 8, 0));

        assertTrue(result.closures.isEmpty());
        assertEquals(1, result.onClock.size());
        assertEquals("Alice", result.onClock.get(0).name);
    }

    @Test
    public void futureStartIsSkipped() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(8, "", open("e1", "emp1", "2026-03-02", "13:00")),
            LocalDateTime.of(2026, 3, 2, 12, 0));

        assertTrue(result.closures.isEmpty());
        assertTrue(result.onClock.isEmpty());
    }

    @Test
    public void overnightClosureEndsAfterMidnight() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(3, "", open("e1", "emp1", "2026-03-01", "23:00")),
            LocalDateTime.of(2026, 3, 2, 3, 0));

        assertEquals(1, result.closures.size());
        assertEquals("02:00", result.closures.get(0).end);
        assertTrue(result.onClock.isEmpty());
    }

    @Test
    public void reminderEmptyRemindAtIsNull() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 20, 0));

        assertEquals(1, result.onClock.size());
        assertNull(result.reminderMarker);
    }

    @Test
    public void reminderEmptyOnClockIsNull() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "19:00"),
            LocalDateTime.of(2026, 3, 2, 20, 0));

        assertTrue(result.onClock.isEmpty());
        assertNull(result.reminderMarker);
    }

    @Test
    public void reminderWithinWindowIsDue() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "19:00", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 20, 0));

        assertEquals("2026-03-02T19:00", result.reminderMarker);
    }

    @Test
    public void reminderExactlyAtWindowEndIsDue() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "19:00", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 22, 0));

        assertEquals("2026-03-02T19:00", result.reminderMarker);
    }

    @Test
    public void reminderAfterWindowIsNull() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "19:00", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 22, 1));

        assertNull(result.reminderMarker);
    }

    @Test
    public void reminderSameDayBeforeWindowIsNull() {
        // Today one day in the past and already expired, per the current minusDays(1) rule:
        // only a window that runs past midnight is still due before the clock time next day.
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "19:00", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 18, 0));

        assertNull(result.reminderMarker);
    }

    @Test
    public void reminderPostMidnightUsesPreviousDayMarker() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "23:00", open("e1", "emp1", "2026-03-02", "20:00")),
            LocalDateTime.of(2026, 3, 3, 0, 30));

        assertEquals("2026-03-02T23:00", result.reminderMarker);
    }

    @Test
    public void reminderPostMidnightAfterWindowIsNull() {
        // Previous-day 23:00 window expired at 02:00; 02:01 is past it.
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "23:00", open("e1", "emp1", "2026-03-02", "20:00")),
            LocalDateTime.of(2026, 3, 3, 2, 1));

        assertNull(result.reminderMarker);
    }

    @Test
    public void reminderUnparseableRemindAtIsNull() {
        CapWorkerLogic.Computation result = CapWorkerLogic.compute(
            input(0, "bogus", open("e1", "emp1", "2026-03-02", "08:00")),
            LocalDateTime.of(2026, 3, 2, 20, 0));

        assertNull(result.reminderMarker);
    }
}
