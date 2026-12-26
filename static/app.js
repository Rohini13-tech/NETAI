
async function loadNetwork() {
    const button = document.getElementById("refreshBtn");

    button.disabled = true;
    button.textContent = "Scanning...";

    try {
        const response = await fetch("/api/monitor");
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.error || "Network scan failed");
        }

        const tests = result.data.NetworkTests;
        const adapters = result.data.Adapters;

        const online = tests.filter(
            item => item.Status === "Online"
        ).length;

        document.getElementById("status").textContent =
            online === tests.length ? "Healthy" :
            online > 0 ? "Partial" : "Offline";

        const validLatency = tests
            .map(item => item.AverageLatencyMs)
            .filter(value => value !== null);

        const avg = validLatency.length
            ? validLatency.reduce((a, b) => a + b, 0) / validLatency.length
            : null;

        document.getElementById("latency").textContent =
            avg === null ? "N/A" : avg.toFixed(2) + " ms";

        const loss = tests.length
            ? tests.reduce(
                (total, item) => total + item.PacketLossPercent, 0
            ) / tests.length
            : 0;

        document.getElementById("packetLoss").textContent =
            loss.toFixed(2) + "%";

        document.getElementById("targets").textContent = tests.length;

        document.getElementById("networkResults").innerHTML = `
            <table>
                <tr>
                    <th>Target</th>
                    <th>Status</th>
                    <th>Latency</th>
                    <th>Packet Loss</th>
                </tr>
                ${tests.map(item => `
                    <tr>
                        <td>${item.Target}</td>
                        <td>${item.Status}</td>
                        <td>${item.AverageLatencyMs ?? "N/A"} ms</td>
                        <td>${item.PacketLossPercent}%</td>
                    </tr>
                `).join("")}
            </table>
        `;

        document.getElementById("adapterResults").innerHTML = `
            <table>
                <tr>
                    <th>Name</th>
                    <th>Status</th>
                    <th>Speed</th>
                </tr>
                ${adapters.map(adapter => `
                    <tr>
                        <td>${adapter.Name}</td>
                        <td>${adapter.Status}</td>
                        <td>${adapter.LinkSpeed ?? "N/A"}</td>
                    </tr>
                `).join("")}
            </table>
        `;

        const diagnoses = [];

        tests.forEach(item => {
            if (item.Status === "Unreachable") {
                diagnoses.push({
                    severity: "Critical",
                    problem: "Target is unreachable",
                    recommendation:
                        "Check internet connectivity, firewall rules and routing."
                });
            } else if (item.PacketLossPercent > 0) {
                diagnoses.push({
                    severity: "Warning",
                    problem: `Packet loss detected: ${item.PacketLossPercent}%`,
                    recommendation:
                        "Check Wi-Fi signal, network congestion and cables."
                });
            }

            if (
                item.AverageLatencyMs !== null &&
                item.AverageLatencyMs > 150
            ) {
                diagnoses.push({
                    severity: "Warning",
                    problem: `High latency: ${item.AverageLatencyMs} ms`,
                    recommendation:
                        "Check network congestion and routing performance."
                });
            }
        });

        if (diagnoses.length === 0) {
            diagnoses.push({
                severity: "Healthy",
                problem: "No issues detected by current checks.",
                recommendation:
                    "Continue monitoring network performance."
            });
        }

        document.getElementById("diagnosisResults").innerHTML =
            diagnoses.map(item => `
                <div class="diagnosis-item">
                    <strong>${item.severity}</strong>
                    <p>${item.problem}</p>
                    <p>Recommendation: ${item.recommendation}</p>
                </div>
            `).join("");

        // Load chart after the latest scan has been saved.
        await loadHistory();

    } catch (error) {
        document.getElementById("status").textContent = "Error";
        document.getElementById("networkResults").textContent =
            error.message;

    } finally {
        button.disabled = false;
        button.textContent = "Run Network Scan";
    }
}


async function loadHistory() {
    try {
        const response = await fetch("/api/history");
        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(result.error || "History loading failed");
        }

        const canvas = document.getElementById("latencyChart");

        if (!canvas) {
            return;
        }

        const ctx = canvas.getContext("2d");
        const width = canvas.clientWidth;

        if (width <= 0) {
            return;
        }

        const height = 260;
        const pixelRatio = window.devicePixelRatio || 1;

        canvas.width = width * pixelRatio;
        canvas.height = height * pixelRatio;

        ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        ctx.clearRect(0, 0, width, height);

        const history = result.history;

        if (history.length === 0) {
            ctx.fillStyle = "#91a1bc";
            ctx.font = "14px Arial";
            ctx.fillText("No history available yet.", 20, 40);
            return;
        }

        const values = history.map(scan => {
            const tests = scan.NetworkTests || [];

            const valid = tests
                .map(item => item.AverageLatencyMs)
                .filter(value => value !== null && value !== undefined);

            return valid.length
                ? valid.reduce((a, b) => a + b, 0) / valid.length
                : null;
        });

        const validValues = values.filter(value => value !== null);

        if (validValues.length === 0) {
            ctx.fillStyle = "#91a1bc";
            ctx.font = "14px Arial";
            ctx.fillText("No valid latency measurements.", 20, 40);
            return;
        }

        const maxValue = Math.max(...validValues, 100);
        const padding = 35;
        const chartWidth = width - padding * 2;
        const chartHeight = height - padding * 2;

        // Draw horizontal grid lines.
        ctx.strokeStyle = "#34445f";
        ctx.lineWidth = 1;

        for (let i = 0; i <= 4; i++) {
            const y = padding + (chartHeight / 4) * i;

            ctx.beginPath();
            ctx.moveTo(padding, y);
            ctx.lineTo(width - padding, y);
            ctx.stroke();
        }

        // Draw latency line.
        ctx.beginPath();

        let started = false;

        values.forEach((value, index) => {
            if (value === null) {
                started = false;
                return;
            }

            const x = values.length === 1
                ? width / 2
                : padding + (index / (values.length - 1)) * chartWidth;

            const y = height - padding -
                (value / maxValue) * chartHeight;

            if (!started) {
                ctx.moveTo(x, y);
                started = true;
            } else {
                ctx.lineTo(x, y);
            }
        });

        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 3;
        ctx.stroke();

        // Draw measurement points.
        values.forEach((value, index) => {
            if (value === null) return;

            const x = values.length === 1
                ? width / 2
                : padding + (index / (values.length - 1)) * chartWidth;

            const y = height - padding -
                (value / maxValue) * chartHeight;

            ctx.beginPath();
            ctx.arc(x, y, 5, 0, Math.PI * 2);
            ctx.fillStyle = "#38bdf8";
            ctx.fill();
        });

        ctx.fillStyle = "#91a1bc";
        ctx.font = "12px Arial";
        ctx.fillText("Latency (ms)", padding, 18);

    } catch (error) {
        console.error("History chart error:", error);
    }
}


// Start the application dashboard.
loadNetwork();
