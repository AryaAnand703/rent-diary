<!doctype html>
<html lang="en">
<head><meta charset="utf-8"></head>
<body style="font-family:Arial,sans-serif;color:#10231f;background:#f6f8f7;padding:20px;">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #dbe4e0;border-radius:12px;padding:20px;">
        <h2 style="color:#0f766e;margin:0 0 6px;">{{ $owner->property_name }}</h2>
        <p style="margin:0 0 14px;color:#4f6660;">Monthly Rent Report — <strong>{{ $report['month_label'] }}</strong></p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:14px;">
            <tr>
                <td style="padding:10px;background:#eff4f2;border:1px solid #dbe4e0;"><strong>Expected:</strong><br>{{ $owner->formatMoney($report['total_expected']) }}</td>
                <td style="padding:10px;background:#dcfce7;border:1px solid #dbe4e0;color:#15803d;"><strong>Collected ({{ $report['collection_pct'] }}%):</strong><br>{{ $owner->formatMoney($report['total_collected']) }}</td>
                <td style="padding:10px;background:#fee2e2;border:1px solid #dbe4e0;color:#b91c1c;"><strong>Pending:</strong><br>{{ $owner->formatMoney($report['total_pending']) }}</td>
            </tr>
        </table>
        <p style="font-size:13px;color:#4f6660;">The full room-by-room PDF report (<strong>RentReport_{{ $report['month'] }}.pdf</strong>) is attached to this email.</p>
        <p style="font-size:12px;color:#607570;margin-top:20px;">— Sent automatically by RentDiary</p>
    </div>
</body>
</html>
