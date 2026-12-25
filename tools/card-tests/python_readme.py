"""Runs the samples in the Python kit's README, one after another as they're written, and checks what they answer."""
import re
import sys

import flask
import leafcards

samples = re.findall(r"```python\n(.*?)```", open(sys.argv[1], encoding="utf-8").read(), re.S)
names = {}


def tap(id, action):
    return {"ask": "event", "event": {"id": id, "action": action, "value": None, "inputs": {}}}


def said(id, number):
    return names["cards"].answer("water/assistant", {"ask": "run", "id": id, "action": "drank", "inputs": {"number": number}})


exec(samples[0].replace("cards.run(port=18081)", ""), names)
answer = names["cards"].answer
assert "0 of 8" in answer("water", {"ask": "render"})
answer("water", tap("1", "drink"))
assert "1 of 8" in answer("water", tap("1", "drink"))

exec(samples[1], names)
answer = names["cards"].answer
assert "1 of 9" in answer("/water", {"ask": "render", "settings": {"goal": 9}})
assert "Time for" in answer("water/ataglance", {})
assert "That's 3" in said("2", "2")
assert "need a number" in said("3", "x")

names["app"], names["request"] = flask.Flask("test"), flask.request
exec(samples[2], names)
assert "glasses" in answer("water/data", {})
assert "<item" not in answer("water/data", {"clear": ["glasses"]})

exec(samples[3], names)
client = names["app"].test_client()
assert client.post("/leaf/", json={"ask": "describe"}).data.startswith(b"<cards")
assert client.post("/leaf/water", json={"settings": {"goal": 9}}).status_code == 200
assert client.post("/leaf/no", json={}).status_code == 404

for wrong in (lambda: leafcards.text("x", tone="purple"), lambda: leafcards.text("x", colour="red")):
    try:
        wrong()
    except (ValueError, TypeError):
        continue
    raise SystemExit("A mistake wasn't caught")
print("fine")
