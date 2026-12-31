"""Synthetic fixtures for the read-only recap activity scanner."""
import json
import pathlib
import runpy
import tempfile
import unittest

module = runpy.run_path("scripts/recap_activity.py")
scan = module["scan"]


def write_jsonl(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(json.dumps(row) for row in rows) + "\n", encoding="utf-8")


class ActivityScannerTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.home = pathlib.Path(directory.name)

    def test_claude_and_antigravity_counts_hours_projects_tokens_and_titles(self):
        claude = self.home / ".claude" / "projects" / "-home-example-demo" / "session-one.jsonl"
        write_jsonl(claude, [
            {"type": "user", "timestamp": "2024-05-10T01:00:00Z", "sessionId": "s1",
             "cwd": "/home/example/DemoApp",
             "message": {"role": "user", "content": [{"type": "text", "text": "How do I test this?"}]}},
            {"type": "user", "timestamp": "2024-05-10T01:00:30Z", "sessionId": "s1",
             "message": {"role": "user", "content": [{"type": "tool_result", "content": "ok"}]}},
            {"type": "assistant", "timestamp": "2024-05-10T01:01:00Z", "sessionId": "s1",
             "message": {"id": "m1", "role": "assistant", "content": [
                 {"type": "text", "text": "Use a test."},
                 {"type": "tool_use", "id": "t1", "name": "bash"}],
                 "usage": {"input_tokens": 100, "output_tokens": 20, "cache_read_input_tokens": 50}}},
            {"type": "assistant", "timestamp": "2024-05-10T01:01:05Z", "sessionId": "s1",
             "message": {"id": "m1", "role": "assistant", "content": [
                 {"type": "tool_use", "id": "t1", "name": "bash"}],
                 "usage": {"input_tokens": 100, "output_tokens": 20, "cache_read_input_tokens": 50}}},
            {"type": "assistant", "timestamp": "2024-05-10T01:02:00Z", "sessionId": "s1",
             "message": {"id": "m2", "role": "assistant", "content": [
                 {"type": "tool_use", "id": "t2", "name": "read"}]}},
            {"type": "summary", "timestamp": "2024-05-10T01:03:00Z", "summary": "Fix https://example.invalid flow"},
        ])
        # Subagent transcripts are ignored completely.
        write_jsonl(self.home / ".claude" / "projects" / "-home-example-demo" / "session-one" / "subagents" / "agent-a.jsonl", [
            {"type": "user", "timestamp": "2024-05-10T02:00:00Z", "sessionId": "sub",
             "message": {"role": "user", "content": "synthetic task prompt"}},
        ])
        write_jsonl(self.home / ".gemini" / "antigravity" / "brain" / "ac1" / ".system_generated" / "logs" / "transcript.jsonl", [
            {"type": "USER_INPUT", "created_at": "2024-06-15T08:00:00Z", "content": "Plan the day"},
            {"type": "PLANNER_RESPONSE", "created_at": "2024-06-15T08:01:00Z", "id": "p1",
             "content": "Here is the plan", "usage": {"input_tokens": 10, "output_tokens": 5, "cache_read_tokens": 2}},
            {"type": "GENERIC", "created_at": "2024-06-15T08:02:00Z", "name": "tool_call"},
        ])
        write_jsonl(self.home / ".gemini" / "antigravity" / "brain" / "bg1" / ".system_generated" / "logs" / "transcript.jsonl", [
            {"type": "PLANNER_RESPONSE", "created_at": "2024-06-16T03:00:00Z", "id": "p2", "content": "background"},
        ])
        result = scan(2024, home=self.home, tz="UTC", only_sources=["Claude Code", "Antigravity"])
        self.assertEqual(result["timeZone"], "UTC")
        totals = result["totals"]
        self.assertEqual((totals["sessions"], totals["backgroundSessions"], totals["subagentSessions"]), (2, 1, 0))
        self.assertEqual((totals["userTurns"], totals["assistantMessages"], totals["toolActions"]), (2, 3, 3))
        self.assertEqual(totals["messages"], 5)
        self.assertEqual(totals["activeDays"], 2)
        self.assertEqual(totals["longestStreak"], 1)
        self.assertEqual(result["hourly"][1], 1)
        self.assertEqual(result["hourly"][8], 1)
        self.assertEqual(result["monthly"][4]["userTurns"], 1)
        self.assertEqual(result["monthly"][5]["assistantMessages"], 1)
        claude_out = next(s for s in result["sources"] if s["source"] == "Claude Code")
        self.assertEqual((claude_out["sessions"], claude_out["userTurns"], claude_out["assistantMessages"]),
                         (1, 1, 2))
        self.assertEqual(claude_out["toolActions"], 2)
        self.assertEqual(claude_out["tokens"]["input"], 100)
        self.assertEqual(claude_out["tokens"]["cacheRead"], 50)
        self.assertEqual(claude_out["monthly"][4]["toolActions"], 2)
        self.assertTrue(claude_out["projects"])
        self.assertEqual(claude_out["projects"][0]["userTurns"], 1)
        self.assertTrue(claude_out["titles"])
        self.assertIn("[url]", claude_out["titles"][0]["title"])
        self.assertNotIn("example.invalid", claude_out["titles"][0]["title"])
        antigravity = next(s for s in result["sources"] if s["source"] == "Antigravity")
        self.assertEqual((antigravity["sessions"], antigravity["backgroundSessions"], antigravity["userTurns"]),
                         (1, 1, 1))
        self.assertEqual(antigravity["toolActions"], 1)
        self.assertEqual(antigravity["tokens"]["input"], 10)
        usage = result["localUsage"]
        self.assertTrue(usage["available"])
        self.assertEqual(usage["input"], 110)
        self.assertEqual(usage["output"], 25)
        self.assertEqual(usage["cacheRead"], 52)
        self.assertEqual(next(m for m in usage["monthly"] if m["month"] == 6)["input"], 10)
        # Every source invariant required by the Node merger holds.
        self.assertEqual(totals["messages"], totals["userTurns"] + totals["assistantMessages"])
        self.assertEqual(sum(result["hourly"]), totals["userTurns"])
        self.assertEqual(sum(m["sessions"] for m in result["monthly"]), totals["sessions"])
        self.assertEqual(sum(s["messages"] for s in result["sources"]), totals["messages"])

    def test_empty_home_is_safe_and_year_filter_applies(self):
        write_jsonl(self.home / ".claude" / "projects" / "-home-example-demo" / "old.jsonl", [
            {"type": "user", "timestamp": "2023-01-01T00:00:00Z", "sessionId": "old",
             "message": {"role": "user", "content": "Old question"}},
        ])
        result = scan(2024, home=self.home, tz="UTC", only_sources=["Claude Code"])
        self.assertEqual(result["sources"], [])
        self.assertEqual(result["totals"]["userTurns"], 0)
        self.assertEqual(result["totals"]["messages"], 0)
        self.assertEqual(result["hourly"], [0] * 24)
        self.assertFalse(result["localUsage"]["available"])
        self.assertEqual(result["projects"], [])
        self.assertEqual(result["titles"], [])

    def test_workbuddy_skips_subagents_and_dedupes_assistants(self):
        base = self.home / ".workbuddy" / "projects" / "-home-example-demo"
        write_jsonl(base / "main.jsonl", [
            {"type": "message", "timestamp": 1715302800, "sessionId": "w1", "role": "user",
             "content": [{"type": "text", "text": "Hello"}]},
            {"type": "message", "timestamp": 1715302860, "sessionId": "w1", "role": "assistant",
             "id": "a1", "content": "Hi", "usage": {"inputTokens": 5, "outputTokens": 2}},
            {"type": "message", "timestamp": 1715302860, "sessionId": "w1", "role": "assistant",
             "id": "a1", "content": "Hi", "usage": {"inputTokens": 5, "outputTokens": 2}},
            {"type": "function_call", "timestamp": 1715302920, "sessionId": "w1",
             "callId": "c1", "usage": {"inputTokens": 1, "outputTokens": 1}},
            {"type": "ai-title", "timestamp": 1715303000, "aiTitle": "Demo title"},
        ])
        write_jsonl(base / "main" / "subagents" / "ignored.jsonl", [
            {"type": "message", "timestamp": 1715302800, "sessionId": "sub", "role": "user",
             "content": "Ignored prompt"},
        ])
        result = scan(2024, home=self.home, tz="UTC", only_sources=["WorkBuddy"])
        source = result["sources"][0]
        self.assertEqual((source["sessions"], source["userTurns"], source["assistantMessages"]),
                         (1, 1, 1))
        self.assertEqual(source["toolActions"], 1)
        self.assertEqual(source["tokens"]["input"], 6)
        self.assertEqual(source["titles"][0]["title"], "Demo title")


if __name__ == "__main__":
    unittest.main(verbosity=2)
