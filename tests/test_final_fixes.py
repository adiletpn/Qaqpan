"""Fixes before the final: transfer context, phone transfers, the scam card, statements and the assistant template."""

import os

os.environ["QAQPAN_DEMO"] = "1"

import pytest
from fastapi.testclient import TestClient

from api.main import app

c = TestClient(app)


@pytest.fixture(autouse=True)
def reset():
    c.post("/api/director/reset")


def send(acc, amount, purpose=None, who="madina"):
    ctx = {"purpose": purpose} if purpose else {}
    return c.post("/api/transfers", json={"client_id": who, "account": acc, "amount": amount, "context": ctx}).json()


def test_zero_card_is_a_known_scam_card():
    t = send("0000 0000 0000 0000", 20_000)
    assert t["level"] == 2 and t["status"] != "completed"


def test_transfer_by_phone_number_in_any_format():
    a = send("+7 701 234 56 78", 15_000)
    b = send("87012345678", 16_000)
    assert a["status"] == "completed" and b["status"] == "completed"
    assert c.post("/api/recipients/check", json={"client_id": "madina", "account": "8 701 234 56 78"}).status_code == 200


@pytest.mark.parametrize("purpose", ["official", "invest"])
def test_risky_purpose_stops_the_transfer(purpose):
    assert send("KZ22 1111 2222 3333 4444", 120_000, purpose)["level"] == 2


def test_family_purpose_is_not_stopped():
    assert send("KZ11 1111 2222 3333 4444", 30_000, "family")["level"] == 0


def test_scam_message_today_raises_the_next_transfer():
    c.post("/api/messages/check", json={"client_id": "madina", "text": "Ваша ЭЦП истекает, продлите по ссылке egov-kz.top", "lang": "ru"})
    t = send("KZ44 1111 2222 3333 4444", 120_000)
    assert t["level"] == 2 and any("проверенное сообщение" in r for r in t["reasons"])


def test_statement_uses_the_victims_own_words():
    story = "Позвонили с номера +7 701 234 56 78 из службы безопасности банка, я перевела 350 тысяч на карту 4400 4302 1111 2222"
    body = c.post("/api/victim/help", json={"client_id": "aigerim", "lang": "ru", "story": story}).json()["statement"]["body"]
    assert "+77012345678" in body and "350 000 ₸" in body and "4400 4302 1111 2222" in body and "банка" in body
    assert "[номер]" not in body and "Обстоятельства" in body


@pytest.mark.parametrize("q", ["Как приготовить плов?", "Расскажи анекдот", "Кто выиграет чемпионат мира?"])
def test_off_topic_gets_the_approved_template(q):
    r = c.post("/api/assistant", json={"client_id": "aigerim", "lang": "ru", "messages": [{"role": "user", "content": q}]}).json()
    assert r["source"] == "template" and "безопасностью ваших денег" in r["reply"]
