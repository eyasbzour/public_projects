package app.daftar.timecard;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 36)
public class CapWorkerParseTest {

    @Test
    public void parsesFieldMapping() throws Exception {
        String json = "{"
            + "\"autoOutHrs\": 8.5,"
            + "\"remindAt\": \"19:00\","
            + "\"remindTitle\": \"Still clocked in\","
            + "\"subNone\": \"none:{n}\","
            + "\"subMany\": \"many:{n}\","
            + "\"out\": \"Out\","
            + "\"undo\": \"Undo\","
            + "\"failed\": \"Not saved\","
            + "\"am\": \"AM\","
            + "\"pm\": \"PM\","
            + "\"employees\": ["
            + "  {\"id\": \"emp1\", \"name\": \"Alice\", \"rate\": 25},"
            + "  null,"
            + "  {\"id\": \"emp2\", \"name\": \"Bob\"}"
            + "],"
            + "\"entries\": ["
            + "  {\"id\": \"e1\", \"empId\": \"emp1\", \"date\": \"2026-03-02\", \"start\": \"08:00\", \"keepOpen\": true},"
            + "  {\"id\": \"e2\", \"empId\": \"emp2\", \"date\": \"2026-03-02\", \"start\": \"09:00\", \"end\": \"17:00\", \"hours\": 8}"
            + "]"
            + "}";

        CapWorkerLogic.SnapshotInput input = CapWorkerLogic.parse(new JSONObject(json));

        assertNotNull(input);
        assertEquals(8.5, input.capHrs, 0.0001);
        assertEquals("19:00", input.remindAt);
        assertEquals("Still clocked in", input.remindTitle);
        assertEquals("none:{n}", input.subNone);
        assertEquals("many:{n}", input.subMany);
        assertEquals("Out", input.out);
        assertEquals("Undo", input.undo);
        assertEquals("Not saved", input.failed);
        assertEquals("AM", input.am);
        assertEquals("PM", input.pm);

        assertEquals(2, input.employeeNames.size());
        assertEquals("Alice", input.employeeNames.get("emp1"));
        assertEquals("Bob", input.employeeNames.get("emp2"));

        assertEquals(2, input.entries.size());
        CapWorkerLogic.EntryInput first = input.entries.get(0);
        assertEquals("e1", first.id);
        assertEquals("emp1", first.empId);
        assertEquals("2026-03-02", first.date);
        assertEquals("08:00", first.start);
        assertEquals("", first.end);
        assertFalse(first.hasHours);
        assertTrue(first.keepOpen);

        CapWorkerLogic.EntryInput second = input.entries.get(1);
        assertEquals("e2", second.id);
        assertEquals("emp2", second.empId);
        assertEquals("2026-03-02", second.date);
        assertEquals("09:00", second.start);
        assertEquals("17:00", second.end);
        assertTrue(second.hasHours);
        assertFalse(second.keepOpen);
    }

    @Test
    public void hasHoursDistinguishesPresentMissingAndNull() throws Exception {
        String json = "{"
            + "\"entries\": ["
            + "  {\"id\": \"e1\", \"empId\": \"emp1\", \"date\": \"2026-03-02\", \"start\": \"08:00\", \"hours\": 5},"
            + "  {\"id\": \"e2\", \"empId\": \"emp1\", \"date\": \"2026-03-02\", \"start\": \"08:00\"},"
            + "  {\"id\": \"e3\", \"empId\": \"emp1\", \"date\": \"2026-03-02\", \"start\": \"08:00\", \"hours\": null}"
            + "]"
            + "}";

        CapWorkerLogic.SnapshotInput input = CapWorkerLogic.parse(new JSONObject(json));

        assertNotNull(input);
        assertEquals(3, input.entries.size());
        assertTrue(input.entries.get(0).hasHours);
        assertFalse(input.entries.get(1).hasHours);
        assertFalse(input.entries.get(2).hasHours);
    }

    @Test
    public void missingSubStringsDefaultToEmpty() throws Exception {
        String json = "{\"autoOutHrs\": 0, \"entries\": []}";

        CapWorkerLogic.SnapshotInput input = CapWorkerLogic.parse(new JSONObject(json));

        assertNotNull(input);
        assertEquals("", input.subNone);
        assertEquals("", input.subMany);
        assertEquals("", input.remindAt);
        assertEquals("", input.remindTitle);
        assertEquals(0.0, input.capHrs, 0.0001);
        assertTrue(input.employeeNames.isEmpty());
        assertTrue(input.entries.isEmpty());
    }

    @Test
    public void missingEntriesArrayReturnsNull() throws Exception {
        String json = "{\"autoOutHrs\": 8, \"remindAt\": \"19:00\"}";

        assertNull(CapWorkerLogic.parse(new JSONObject(json)));
    }

    @Test
    public void nullEntryInEntriesArrayIsSkippedAndMissingFieldsDefaultEmpty() throws Exception {
        String json = "{"
            + "\"entries\": ["
            + "  null,"
            + "  {\"id\": \"e2\"}"
            + "]"
            + "}";

        CapWorkerLogic.SnapshotInput input = CapWorkerLogic.parse(new JSONObject(json));

        assertNotNull(input);
        assertEquals(1, input.entries.size());
        CapWorkerLogic.EntryInput only = input.entries.get(0);
        assertEquals("e2", only.id);
        assertEquals("", only.empId);
        assertEquals("", only.date);
        assertEquals("", only.start);
        assertEquals("", only.end);
        assertFalse(only.hasHours);
    }
}
