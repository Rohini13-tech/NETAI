$ErrorActionPreference = "SilentlyContinue"

$targets = @("1.1.1.1", "8.8.8.8")
$results = @()

foreach ($target in $targets) {

    $responses = @(
        Test-Connection -ComputerName $target -Count 4
    )

    $received = $responses.Count
    $sent = 4

    $latencies = @(
        $responses | ForEach-Object {
            [double]$_.ResponseTime
        }
    )

    $averageLatency = $null

    if ($received -gt 0) {
        $averageLatency = [math]::Round(
            ($latencies | Measure-Object -Average).Average, 2
        )
    }

    $packetLoss = [math]::Round(
        (($sent - $received) / $sent) * 100, 2
    )

    $results += [PSCustomObject]@{
        Target = $target
        Sent = $sent
        Received = $received
        PacketLossPercent = $packetLoss
        AverageLatencyMs = $averageLatency
        Status = if ($received -gt 0) {
            "Online"
        } else {
            "Unreachable"
        }
    }
}

$adapters = @(
    Get-NetAdapter |
    Select-Object Name, Status, LinkSpeed, MacAddress
)

$output = [PSCustomObject]@{
    Timestamp = (Get-Date).ToString("o")
    NetworkTests = $results
    Adapters = $adapters
}

$output | ConvertTo-Json -Depth 6