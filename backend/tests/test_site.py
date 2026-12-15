"""The built frontend is served at / in a deployment, without hiding the API."""

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import mount_site


def test_site_is_served_beside_the_api(tmp_path):
    (tmp_path / "index.html").write_text("<p>SnowLearning</p>")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "app.js").write_text("console.log(1)")
    site = FastAPI()
    site.get("/api/ping")(lambda: {"ok": True})
    mount_site(site, str(tmp_path))
    client = TestClient(site)

    assert client.get("/").text == "<p>SnowLearning</p>"
    assert client.get("/assets/app.js").text == "console.log(1)"
    assert client.get("/api/ping").json() == {"ok": True}
    assert client.get("/missing.js").status_code == 404
