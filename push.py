"""Short-lived one-shot reminders. Keep subscription data in memory only."""
import base64
import json
import os
import re
import secrets
import threading
import time
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from py_vapid import Vapid
from pywebpush import webpush

key = Vapid.from_string(os.environ["VAPID_PRIVATE_KEY"]) if os.getenv("VAPID_PRIVATE_KEY") else Vapid()
if not os.getenv("VAPID_PRIVATE_KEY"):
    key.generate_keys()
public = base64.urlsafe_b64encode(key.public_key.public_bytes(
    Encoding.X962, PublicFormat.UncompressedPoint)).decode().rstrip("=")
pending = {}
lock = threading.Lock()
endpoint = re.compile(r'https://(?:web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com)/[a-zA-Z0-9_:./%=-]{10,1800}')

def prediction(job, feed, now):
    for trip in feed["trips"]:
        if (trip["trip"] != job["trip"] or trip["day"] != job["day"]
                or abs(trip["updated"]-now)>90):
            continue
        start = trip["stops"].get(str(job["origin"]))
        end = trip["stops"].get(str(job["dest"]))
        if start and end and end[0] >= start[1]:
            return start[1]

def register(data, snapshot):
    if "cancel" in data:
        with lock:
            pending.pop(str(data["cancel"]), None)
        return {}
    sub = data["subscription"]
    if not endpoint.fullmatch(sub["endpoint"]) or not all(
            re.fullmatch('[A-Za-z0-9_-]{16,120}={0,2}',sub["keys"][k]) for k in ("auth","p256dh")):
        raise ValueError()
    job={k:data[k] for k in ("walk","origin","dest","trip","day","subscription")}
    job["subscription"]={"endpoint":sub["endpoint"],"keys":{k:sub["keys"][k] for k in ("auth","p256dh")}}
    if type(job["walk"]) is not int or not 0 <= job["walk"] <= 90 or not job["trip"]:
        raise ValueError()
    feed=json.loads(snapshot())
    now=time.time()
    depart=prediction(job,feed,now)
    if not depart or not now+(job["walk"]+3)*60 < depart <= now+7200:
        raise ValueError()
    token=secrets.token_urlsafe(24)
    job["expires"]=now+7200
    with lock:
        if len(pending)>=300:
            raise ValueError()
        for old,other in list(pending.items()):
            if other["subscription"]["endpoint"]==sub["endpoint"]:
                pending.pop(old)
        pending[token]=job
    return dict(token=token,expires=job["expires"])

def tick(snapshot):
    with lock:
        jobs=list(pending.items())
    if not jobs:
        return
    feed=json.loads(snapshot())
    now=time.time()
    for token,job in jobs:
        depart=prediction(job,feed,now)
        expired=now>=job["expires"]
        if not expired and (not depart or depart-now>(job["walk"]+3)*60):
            continue
        with lock:
            if not pending.pop(token,None):
                continue
        if expired or not depart or depart<=now:
            continue
        try:
            webpush(subscription_info=job["subscription"],data=json.dumps({
                "depart":depart,"walk":job["walk"]}),vapid_private_key=key,
                vapid_claims={"sub":"https://kc-streetcar-beta.onrender.com"},
                timeout=6,ttl=45)
        except Exception as error:
            print("Push delivery:",type(error).__name__,flush=True)

def run(snapshot):
    while True:
        time.sleep(15)
        try:
            tick(snapshot)
        except Exception as error:
            print("Reminder check:",type(error).__name__,flush=True)
