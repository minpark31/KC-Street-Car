"""Exercise VAPID signing and encryption without sending a notification."""
import json
from unittest.mock import patch
import push

now=1800000000
trip=dict(trip="run",day="day",updated=now,stops={"1":[0,now+600],"2":[now+900,0]})
def feed():
    return json.dumps({"trips":[trip]})
data=dict(trip="run",day="day",origin=1,dest=2,walk=5,subscription={
    "endpoint":"https://web.push.apple.com/this-is-a-test",
    "keys":{"auth":"AAAAAAAAAAAAAAAAAAAAAA","p256dh":push.public}})
with patch("time.time",return_value=now), patch("requests.post") as post:
    post.return_value.status_code=201
    job=push.register(data,feed)
    push.register({"cancel":job["token"]},feed)
    assert not push.pending
    push.register(data,feed)
    push.tick(feed)
    assert not post.called
    trip["stops"]["1"][1]=now+470
    push.tick(feed)
    push.tick(feed)
    assert post.call_count==1
print("PASS")
