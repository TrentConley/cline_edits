// server.js
const express = require("express")
const fs = require("fs")
const path = require("path")

const app = express()
const PORT = 8000

// ────────────────────────────────────────────────────────────
// middleware
app.use(express.json())
app.use(express.static("public"))

// ensure logs dir exists
const logsDir = path.join(__dirname, "logs")
if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir)

// ────────────────────────────────────────────────────────────
// helpers
function appendEvent(ev) {
	const today = new Date().toISOString().split("T")[0]
	const logFile = path.join(logsDir, `telemetry-${today}.jsonl`)
	fs.appendFileSync(logFile, JSON.stringify(ev) + "\n")
}

// ────────────────────────────────────────────────────────────
// capture endpoints (single + batch)
app.post("/capture/", (req, res) => {
	try {
		const event = { timestamp: new Date().toISOString(), ...req.body }
		console.log("📊 Telemetry Event:", JSON.stringify(event, null, 2))
		appendEvent(event)
		res.json({ status: 1 })
	} catch (err) {
		console.error("Error processing telemetry:", err)
		res.status(500).json({ error: "Internal server error" })
	}
})

app.post("/batch/", (req, res) => {
	try {
		const { batch = [] } = req.body || {}
		batch.forEach((ev) => {
			const event = { timestamp: new Date().toISOString(), ...ev }
			console.log("📊 Telemetry Event:", JSON.stringify(event, null, 2))
			appendEvent(event)
		})
		res.json({ status: 1 })
	} catch (err) {
		console.error("Error processing batch:", err)
		res.status(500).json({ error: "Internal server error" })
	}
})

// ────────────────────────────────────────────────────────────
// health
app.get("/health", (_, res) => {
	res.json({ status: "ok", timestamp: new Date().toISOString() })
})

// stats (aggregated counts)
app.get("/stats", (_, res) => {
	try {
		const files = fs.readdirSync(logsDir).filter((f) => f.endsWith(".jsonl"))
		const totals = Object.create(null)
		const accepted = { option_selected: 0, thumbs_up: 0, diffs_accepted: 0, lines_accepted: 0 }
		const rejected = { options_ignored: 0, thumbs_down: 0, diffs_rejected: 0, lines_rejected: 0 }

		files.forEach((f) => {
			const lines = fs.readFileSync(path.join(logsDir, f), "utf8").trim().split("\n").filter(Boolean)

			lines.forEach((line) => {
				const ev = JSON.parse(line)
				totals[ev.event] = (totals[ev.event] || 0) + 1

				if (ev.event === "task.option_selected") accepted.option_selected++
				if (ev.event === "task.options_ignored") rejected.options_ignored++
				if (ev.event === "task.feedback") {
					if (ev.properties?.feedbackType === "thumbs_up") accepted.thumbs_up++
					if (ev.properties?.feedbackType === "thumbs_down") rejected.thumbs_down++
				}
				// New diff metrics
				if (ev.event === "task.diff_accepted") {
					accepted.diffs_accepted++
					accepted.lines_accepted += ev.properties?.totalLinesChanged || 0
				}
				if (ev.event === "task.diff_rejected") {
					rejected.diffs_rejected++
					rejected.lines_rejected += ev.properties?.totalLinesChanged || 0
				}
			})
		})

		res.json({ totals, accepted, rejected })
	} catch (err) {
		console.error("stats error", err)
		res.status(500).json({ error: "stats failed" })
	}
})

// recent-events API (last 20 of today)
app.get("/api/events", (_, res) => {
	try {
		const today = new Date().toISOString().split("T")[0]
		const logFile = path.join(logsDir, `telemetry-${today}.jsonl`)
		if (!fs.existsSync(logFile)) return res.json([])

		const events = fs.readFileSync(logFile, "utf8").trim().split("\n").filter(Boolean).map(JSON.parse).slice(-20).reverse()

		res.json(events)
	} catch (err) {
		console.error("Error reading events:", err)
		res.json([])
	}
})

// ────────────────────────────────────────────────────────────
// dashboard
app.get("/", (_, res) => {
	res.send(`
<!DOCTYPE html>
<html>
<head>
  <title>Cline Telemetry Dashboard</title>
  <meta charset="utf-8">
  <style>
    body { font-family: Arial, sans-serif; margin: 20px; }
    .header { background:#f5f5f5; padding:20px; border-radius:5px; margin-bottom:20px; }
    .event  { background:#f9f9f9; padding:10px; margin:10px 0; border-left:4px solid #007cba; }
    .timestamp { color:#666; font-size:0.9em; }
    .event-type{ font-weight:bold; color:#007cba; }
    pre { background:#f0f0f0; padding:10px; overflow-x:auto; }

    .metrics-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; margin-bottom: 20px; }
    .metric-card { background: #fff; border: 1px solid #ddd; border-radius: 8px; padding: 20px; }
    .metric-title { font-size: 18px; font-weight: bold; margin-bottom: 15px; color: #333; }
    .metric-value { font-size: 24px; font-weight: bold; margin: 5px 0; }
    .accepted { color: #28a745; }
    .rejected { color: #dc3545; }
    
    table { border-collapse:collapse; margin-top:20px; width: 100%; }
    th,td { border:1px solid #ddd; padding:8px; text-align:center; }
    th { background:#007cba; color:#fff; }
    
    .summary-stats { background: #e9ecef; padding: 15px; border-radius: 5px; margin-bottom: 20px; }
    .summary-stats h3 { margin-top: 0; }
  </style>
</head>
<body>
  <div class="header">
    <h1>🔍 Cline Telemetry Dashboard</h1>
    <p>Endpoint: <code>http://localhost:${PORT}/capture/</code></p>
  </div>

  <div id="summary">Loading summary...</div>

  <h2>Metrics (Accepted vs Rejected)</h2>
  <div class="metrics-grid">
    <div class="metric-card">
      <div class="metric-title">🟢 Accepted</div>
      <div id="accepted-metrics">Loading...</div>
    </div>
    <div class="metric-card">
      <div class="metric-title">🔴 Rejected</div>
      <div id="rejected-metrics">Loading...</div>
    </div>
  </div>

  <h2>Detailed Breakdown</h2>
  <div id="detailed-metrics">Loading...</div>

  <h2>Recent Events</h2>
  <div id="events">Loading...</div>

  <script>
    // recent events
    function loadEvents() {
      fetch('/api/events')
        .then(r=>r.json())
        .then(events=>{
          const div=document.getElementById('events')
          if(events.length===0){ div.innerHTML='<p>No events yet.</p>'; return }
          div.innerHTML = events.map(ev => \`
             <div class="event">
               <div class="timestamp">\${ev.timestamp}</div>
               <div class="event-type">\${ev.event}</div>
               <pre>\${JSON.stringify(ev,null,2)}</pre>
             </div>\`).join('')
        })
        .catch(()=>{document.getElementById('events').innerHTML='<p>Error loading events</p>'})
    }

    // metrics
    function loadStats() {
      fetch('/stats')
        .then(r=>r.json())
        .then(s=>{
          const acc=s.accepted||{}
          const rej=s.rejected||{}
          const tot=s.totals || {}

          // Summary stats
          const totalDiffs = (acc.diffs_accepted || 0) + (rej.diffs_rejected || 0)
          const totalLines = (acc.lines_accepted || 0) + (rej.lines_rejected || 0)
          const acceptanceRate = totalDiffs > 0 ? ((acc.diffs_accepted || 0) / totalDiffs * 100).toFixed(1) : '0.0'
          
          document.getElementById('summary').innerHTML = \`
            <div class="summary-stats">
              <h3>📊 Summary</h3>
              <p><strong>Total Diffs:</strong> \${totalDiffs} | <strong>Acceptance Rate:</strong> \${acceptanceRate}%</p>
              <p><strong>Total Lines Changed:</strong> \${totalLines.toLocaleString()}</p>
            </div>
          \`

          // Accepted metrics
          document.getElementById('accepted-metrics').innerHTML = \`
            <div class="metric-value accepted">\${acc.diffs_accepted || 0}</div>
            <div>Diffs Accepted</div>
            <div class="metric-value accepted">\${(acc.lines_accepted || 0).toLocaleString()}</div>
            <div>Lines Accepted</div>
            <div class="metric-value accepted">\${acc.option_selected || 0}</div>
            <div>Options Selected</div>
            <div class="metric-value accepted">\${acc.thumbs_up || 0}</div>
            <div>Thumbs Up</div>
          \`

          // Rejected metrics  
          document.getElementById('rejected-metrics').innerHTML = \`
            <div class="metric-value rejected">\${rej.diffs_rejected || 0}</div>
            <div>Diffs Rejected</div>
            <div class="metric-value rejected">\${(rej.lines_rejected || 0).toLocaleString()}</div>
            <div>Lines Rejected</div>
            <div class="metric-value rejected">\${rej.options_ignored || 0}</div>
            <div>Options Ignored</div>
            <div class="metric-value rejected">\${rej.thumbs_down || 0}</div>
            <div>Thumbs Down</div>
          \`

          // Detailed breakdown table
          document.getElementById('detailed-metrics').innerHTML = \`
            <table>
              <thead><tr><th>Metric</th><th>Accepted</th><th>Rejected</th><th>Total</th></tr></thead>
              <tbody>
                <tr>
                  <td><strong>Diffs</strong></td>
                  <td class="accepted">\${acc.diffs_accepted || 0}</td>
                  <td class="rejected">\${rej.diffs_rejected || 0}</td>
                  <td>\${(acc.diffs_accepted || 0) + (rej.diffs_rejected || 0)}</td>
                </tr>
                <tr>
                  <td><strong>Lines of Code</strong></td>
                  <td class="accepted">\${(acc.lines_accepted || 0).toLocaleString()}</td>
                  <td class="rejected">\${(rej.lines_rejected || 0).toLocaleString()}</td>
                  <td>\${((acc.lines_accepted || 0) + (rej.lines_rejected || 0)).toLocaleString()}</td>
                </tr>
                <tr>
                  <td><strong>Options</strong></td>
                  <td class="accepted">\${acc.option_selected || 0}</td>
                  <td class="rejected">\${rej.options_ignored || 0}</td>
                  <td>\${(acc.option_selected || 0) + (rej.options_ignored || 0)}</td>
                </tr>
                <tr>
                  <td><strong>Thumbs Feedback</strong></td>
                  <td class="accepted">\${acc.thumbs_up || 0}</td>
                  <td class="rejected">\${rej.thumbs_down || 0}</td>
                  <td>\${(acc.thumbs_up || 0) + (rej.thumbs_down || 0)}</td>
                </tr>
              </tbody>
            </table>
            <h4>All Event Totals</h4>
            <pre>\${JSON.stringify(tot,null,2)}</pre>
          \`
        })
        .catch(()=>{
          document.getElementById('summary').innerHTML='<p>Error loading summary</p>'
          document.getElementById('accepted-metrics').innerHTML='<p>Error loading metrics</p>'
          document.getElementById('rejected-metrics').innerHTML='<p>Error loading metrics</p>'
          document.getElementById('detailed-metrics').innerHTML='<p>Error loading metrics</p>'
        })
    }

    loadEvents()
    loadStats()
    setInterval(loadEvents, 5000)
    setInterval(loadStats, 10000)
  </script>
</body>
</html>
  `)
})

// ────────────────────────────────────────────────────────────
app.listen(PORT, () => {
	console.log(`🚀 Cline Telemetry Server running at http://localhost:${PORT}`)
	console.log(`📊 Dashboard: http://localhost:${PORT}`)
	console.log(`🔗 Capture endpoint: http://localhost:${PORT}/capture/`)
	console.log(`📁 Logs saved to: ${logsDir}`)
})
