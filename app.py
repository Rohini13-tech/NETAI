
from flask import Flask, render_template, jsonify
import subprocess
import json
from pathlib import Path

app = Flask(__name__)

BASE_DIR = Path(__file__).resolve().parent
SCRIPT_PATH = BASE_DIR / "scripts" / "network_monitor.ps1"
LOG_DIR = BASE_DIR / "logs"
HISTORY_FILE = LOG_DIR / "network_history.jsonl"


def run_network_monitor():
    command = [
        "powershell.exe",
        "-NoProfile",
        "-ExecutionPolicy", "Bypass",
        "-File", str(SCRIPT_PATH)
    ]

    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=45
    )

    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip())

    data = json.loads(result.stdout)

    LOG_DIR.mkdir(exist_ok=True)

    with HISTORY_FILE.open("a", encoding="utf-8") as file:
        file.write(json.dumps(data) + "\n")

    return data


def analyze_root_cause(data):
    issues = []

    for target in data.get("NetworkTests", []):
        name = target.get("Target", "Unknown target")
        status = target.get("Status", "")
        packet_loss = float(
            target.get("PacketLossPercent", 0) or 0
        )
        latency = float(
            target.get("AverageLatencyMs", 0) or 0
        )

        if status.lower() != "online":
            issues.append({
                "severity": "Critical",
                "issue": f"{name} is unreachable",
                "cause": "The destination did not respond to connectivity tests.",
                "recommendation": (
                    "Check your internet connection, router, "
                    "firewall, and destination availability."
                )
            })

        elif packet_loss > 0:
            issues.append({
                "severity": "Warning",
                "issue": f"Packet loss detected for {name}",
                "cause": f"{packet_loss}% packet loss was detected.",
                "recommendation": (
                    "Check Wi-Fi signal strength, router stability, "
                    "and network congestion."
                )
            })

        elif latency > 150:
            issues.append({
                "severity": "Warning",
                "issue": f"High latency to {name}",
                "cause": f"Average response time is {latency} ms.",
                "recommendation": (
                    "Check network congestion, Wi-Fi signal, "
                    "and internet connection."
                )
            })

    if not issues:
        issues.append({
            "severity": "Healthy",
            "issue": "No major network issue detected",
            "cause": (
                "Connectivity tests completed without detected "
                "packet loss or high latency."
            ),
            "recommendation": "Continue monitoring network performance."
        })

    return issues


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/api/monitor")
def monitor():
    try:
        data = run_network_monitor()
        diagnosis = analyze_root_cause(data)

        return jsonify({
            "success": True,
            "data": data,
            "diagnosis": diagnosis
        })

    except Exception as error:
        return jsonify({
            "success": False,
            "error": str(error)
        }), 500


@app.route("/api/history")
def history():
    try:
        if not HISTORY_FILE.exists():
            return jsonify({
                "success": True,
                "history": []
            })

        with HISTORY_FILE.open("r", encoding="utf-8") as file:
            records = [
                json.loads(line)
                for line in file
                if line.strip()
            ]

        return jsonify({
            "success": True,
            "history": records[-20:]
        })

    except Exception as error:
        return jsonify({
            "success": False,
            "error": str(error)
        }), 500


if __name__ == "__main__":
    app.run(
        host="127.0.0.1",
        port=5000,
        debug=False
    )
