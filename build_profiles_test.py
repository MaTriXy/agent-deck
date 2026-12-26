import copy
import json
import tempfile
import unittest
from pathlib import Path

import build_profiles as deck

LAYOUT = json.loads(deck.LAYOUT.read_text())


class LayoutTest(unittest.TestCase):
    def setUp(self):
        self.layout = copy.deepcopy(LAYOUT)

    def fails(self, *words):
        with self.assertRaises(deck.LayoutError) as caught:
            deck.build(self.layout)
        for word in words:
            self.assertIn(word, str(caught.exception))

    def test_every_control_leads_to_something(self):
        self.assertNotIn("missing action", deck.resolved(deck.build(self.layout)).values())

    def test_a_shortcut_presses_and_lets_go_in_order(self):
        steps = [(k["keycode"], k["actionType"]) for k in deck.combo_inputs("x", "cmd+shift+k")]
        self.assertEqual(steps, [("KC_LGUI", 1), ("KC_LSFT", 1), ("KC_K", 2), ("KC_LSFT", 0), ("KC_LGUI", 0)])

    def test_says_everything_that_is_wrong(self):
        self.layout["layers"][0]["keys"][2][0] = "stpo"
        self.layout["layers"][1]["joystick"].pop()
        self.layout["actions"]["branch"]["press"] = "command+g"
        self.fails('"stpo" does not exist', "7 picks", "unknown key: command")

    def test_refuses_the_same_phrase_twice(self):
        self.layout["actions"]["again"] = {"label": "yes", "type": "yes"}
        self.fails("the same phrase")

    def test_refuses_a_layer_that_is_not_there(self):
        self.layout["layers"][0]["keys"][3][1] = "layer 6"
        self.fails("there is no layer 6")

    def test_a_new_action_needs_no_page_text(self):
        self.layout["actions"]["hello"] = {"label": "Say hello (Cmd+H)", "press": "cmd+h"}
        self.layout["layers"][0]["keys"][2][0] = "hello"
        key = deck.page_layers(self.layout)[0]["keys"][6]
        self.assertEqual((key["main"], key["hint"]), ("Say hello", "⌘H"))

    def test_notices_a_key_changed_in_input(self):
        device = deck.build(self.layout)
        with tempfile.TemporaryDirectory() as folder:
            saved, deck.LAST_INSTALL = deck.LAST_INSTALL, Path(folder) / "last.json"
            try:
                self.assertIn("has not installed anything", deck.changed_in_input(device)[0])
                deck.LAST_INSTALL.write_text(json.dumps(deck.resolved(device)))
                self.assertEqual(deck.changed_in_input(device), [])
                mic = next(m for m in device["multiactions"] if m["name"].startswith("Mic"))
                mic["onHold"] = deck.ki()
                changes = deck.changed_in_input(device)
                self.assertEqual(len(changes), len(self.layout["layers"]))
                self.assertIn("key R3C1", changes[0])
            finally:
                deck.LAST_INSTALL = saved


if __name__ == "__main__":
    unittest.main()
