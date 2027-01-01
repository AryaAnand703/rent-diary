package com.rentdiary.app;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.DashPathEffect;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

public final class BillPdfBuilder {

    private BillPdfBuilder() {}

    public static byte[] buildPdfBytes(JSONObject data) throws IOException {
        final int W = 595; // A4 width in pt
        final int H = 842; // A4 height in pt
        final float pad = 38f;
        final float innerW = W - pad * 2f;

        PdfDocument doc = new PdfDocument();
        PdfDocument.PageInfo info = new PdfDocument.PageInfo.Builder(W, H, 1).create();
        PdfDocument.Page page = doc.startPage(info);
        Canvas c = page.getCanvas();

        int brand = Color.parseColor("#0f766e");
        int ink = Color.parseColor("#10231f");
        int muted = Color.parseColor("#4f6660");
        int border = Color.parseColor("#d4e1dc");
        int soft = Color.parseColor("#eff6f4");
        int green = Color.parseColor("#15803d");
        int red = Color.parseColor("#b91c1c");
        int amber = Color.parseColor("#b45309");

        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);

        // White paper & top accent strip
        c.drawColor(Color.WHITE);
        p.setColor(brand);
        c.drawRect(0, 0, W, 12, p);

        float y = 52f;

        // Left Header: Property Name & Owner
        p.setColor(brand);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(22f);
        p.setTextAlign(Paint.Align.LEFT);
        c.drawText(data.optString("propertyName", "My Rent Diary"), pad, y, p);

        String owner = data.optString("ownerName", "");
        String ownerPhone = data.optString("ownerPhone", "");
        String propAddr = data.optString("propertyAddress", "");
        if (!owner.isEmpty() || !ownerPhone.isEmpty()) {
            p.setColor(muted);
            p.setTypeface(Typeface.DEFAULT);
            p.setTextSize(10f);
            String ownerLine = (!owner.isEmpty() ? "Owner: " + owner : "")
                    + (!owner.isEmpty() && !ownerPhone.isEmpty() ? " • " : "")
                    + (!ownerPhone.isEmpty() ? "Ph: " + ownerPhone : "");
            c.drawText(ownerLine, pad, y + 15f, p);
        }
        if (!propAddr.isEmpty()) {
            p.setColor(muted);
            p.setTypeface(Typeface.DEFAULT);
            p.setTextSize(8.8f);
            String shortAddr = propAddr.length() > 54 ? propAddr.substring(0, 54) + "…" : propAddr;
            c.drawText(shortAddr, pad, y + (!owner.isEmpty() || !ownerPhone.isEmpty() ? 27f : 15f), p);
        }

        // Right Header: Doc Type, Bill No, Date
        p.setTextAlign(Paint.Align.RIGHT);
        p.setColor(ink);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(14f);
        c.drawText(data.optString("docType", "RENT BILL"), W - pad, y - 2f, p);

        p.setColor(muted);
        p.setTypeface(Typeface.DEFAULT);
        p.setTextSize(9.5f);
        c.drawText("Bill No: " + data.optString("invCode", ""), W - pad, y + 14f, p);
        c.drawText("Date: " + data.optString("issuedDate", ""), W - pad, y + 28f, p);

        y += 44f;
        p.setColor(brand);
        p.setStrokeWidth(2f);
        c.drawLine(pad, y, W - pad, y, p);

        // Parties Section
        y += 22f;
        p.setTextAlign(Paint.Align.LEFT);
        p.setColor(muted);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(8.5f);
        c.drawText("BILLED TO", pad, y, p);

        p.setColor(ink);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(15f);
        c.drawText(data.optString("tenantName", "Tenant"), pad, y + 19f, p);

        p.setColor(muted);
        p.setTypeface(Typeface.DEFAULT);
        p.setTextSize(9.8f);
        float ty = y + 34f;
        String phone = data.optString("tenantPhone", "");
        if (!phone.isEmpty()) {
            c.drawText("Phone: " + phone, pad, ty, p);
            ty += 14f;
        }
        String moveIn = data.optString("moveInDate", "");
        if (!moveIn.isEmpty()) {
            c.drawText("Move-in: " + moveIn, pad, ty, p);
        }

        // Room Box on Right
        float boxW = 178f;
        float boxH = 62f;
        float boxX = W - pad - boxW;
        RectF roomRect = new RectF(boxX, y - 10f, boxX + boxW, y - 10f + boxH);
        p.setColor(soft);
        c.drawRoundRect(roomRect, 8f, 8f, p);
        p.setStyle(Paint.Style.STROKE);
        p.setColor(border);
        p.setStrokeWidth(1f);
        c.drawRoundRect(roomRect, 8f, 8f, p);
        p.setStyle(Paint.Style.FILL);

        p.setColor(muted);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(8f);
        c.drawText("ROOM DETAILS", boxX + 12f, y + 6f, p);

        p.setColor(brand);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(13.5f);
        c.drawText("Room " + data.optString("roomNo", "-"), boxX + 12f, y + 23f, p);

        p.setColor(muted);
        p.setTypeface(Typeface.DEFAULT);
        p.setTextSize(9f);
        String roomMeta = data.optString("roomMeta", "");
        if (!roomMeta.isEmpty()) {
            c.drawText(roomMeta, boxX + 12f, y + 36f, p);
            c.drawText("Month: " + data.optString("monthLabel", ""), boxX + 12f, y + 47f, p);
        } else {
            c.drawText("Month: " + data.optString("monthLabel", ""), boxX + 12f, y + 38f, p);
        }

        y += 76f;

        // Table Header
        RectF thRect = new RectF(pad, y, W - pad, y + 26f);
        p.setColor(brand);
        c.drawRoundRect(thRect, 5f, 5f, p);
        p.setColor(Color.WHITE);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(9f);
        p.setTextAlign(Paint.Align.LEFT);
        c.drawText("DESCRIPTION", pad + 12f, y + 16.5f, p);
        p.setTextAlign(Paint.Align.RIGHT);
        c.drawText("AMOUNT", W - pad - 12f, y + 16.5f, p);
        y += 26f;

        // Line items
        JSONArray items = data.optJSONArray("items");
        if (items != null) {
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item == null) continue;
                String title = item.optString("title", "");
                String sub = item.optString("sub", "");
                String amt = item.optString("amount", "");
                boolean isDiscount = item.optBoolean("isDiscount", false);
                float rowH = sub.isEmpty() ? 32f : 42f;

                p.setColor(isDiscount ? green : ink);
                p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
                p.setTextSize(11.5f);
                p.setTextAlign(Paint.Align.LEFT);
                c.drawText(title, pad + 12f, y + 18f, p);

                if (!sub.isEmpty()) {
                    p.setColor(muted);
                    p.setTypeface(Typeface.DEFAULT);
                    p.setTextSize(9f);
                    c.drawText(sub, pad + 12f, y + 32f, p);
                }

                p.setColor(isDiscount ? green : ink);
                p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
                p.setTextSize(11.5f);
                p.setTextAlign(Paint.Align.RIGHT);
                c.drawText(amt, W - pad - 12f, y + (sub.isEmpty() ? 19f : 21f), p);

                y += rowH;
                p.setColor(border);
                p.setStrokeWidth(0.9f);
                c.drawLine(pad, y, W - pad, y, p);
            }
        }

        y += 22f;

        // Bottom Left: Status Stamp + UPI + Notes
        String status = data.optString("status", "pending");
        int stColor = "paid".equals(status) ? green : "partial".equals(status) ? amber : red;
        int stBg = Color.parseColor("paid".equals(status) ? "#dcfce7" : "partial".equals(status) ? "#fef3c7" : "#fee2e2");
        String statusLabel = data.optString("statusLabel", "PENDING");

        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(11f);
        float stW = p.measureText(statusLabel) + 24f;
        RectF stRect = new RectF(pad, y, pad + stW, y + 25f);
        p.setColor(stBg);
        c.drawRoundRect(stRect, 5f, 5f, p);
        p.setStyle(Paint.Style.STROKE);
        p.setColor(stColor);
        p.setStrokeWidth(1.5f);
        c.drawRoundRect(stRect, 5f, 5f, p);
        p.setStyle(Paint.Style.FILL);
        p.setTextAlign(Paint.Align.LEFT);
        c.drawText(statusLabel, pad + 12f, y + 16.5f, p);

        float ly = y + 40f;
        float leftMaxW = 260f;
        String upiId = data.optString("upiId", "");
        if (!upiId.isEmpty()) {
            RectF upiRect = new RectF(pad, ly, pad + leftMaxW, ly + 28f);
            p.setColor(Color.parseColor("#eef8f5"));
            c.drawRoundRect(upiRect, 6f, 6f, p);
            p.setStyle(Paint.Style.STROKE);
            p.setColor(Color.parseColor("#b6ddd2"));
            p.setStrokeWidth(1f);
            c.drawRoundRect(upiRect, 6f, 6f, p);
            p.setStyle(Paint.Style.FILL);
            p.setColor(Color.parseColor("#0f524c"));
            p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
            p.setTextSize(9.8f);
            c.drawText("Pay via UPI: " + upiId, pad + 10f, ly + 17.5f, p);
            ly += 38f;
        }

        p.setTypeface(Typeface.DEFAULT);
        p.setColor(muted);
        p.setTextSize(9.5f);
        String payNote = data.optString("paymentNote", "");
        if (!payNote.isEmpty()) {
            for (String line : wrap(p, payNote, leftMaxW)) {
                c.drawText(line, pad, ly + 10f, p);
                ly += 14f;
            }
            ly += 4f;
        }
        String billNote = data.optString("billNote", "");
        if (!billNote.isEmpty()) {
            for (String line : wrap(p, "Note: " + billNote, leftMaxW)) {
                c.drawText(line, pad, ly + 10f, p);
                ly += 14f;
            }
        }

        // Bottom Right: Totals Box
        float totW = 225f;
        String payMode = data.optString("paymentMode", "");
        float totH = payMode.isEmpty() ? 98f : 114f;
        float totX = W - pad - totW;
        RectF totRect = new RectF(totX, y, totX + totW, y + totH);
        p.setColor(Color.parseColor("#f5f9f8"));
        c.drawRoundRect(totRect, 8f, 8f, p);
        p.setStyle(Paint.Style.STROKE);
        p.setColor(border);
        p.setStrokeWidth(1f);
        c.drawRoundRect(totRect, 8f, 8f, p);
        p.setStyle(Paint.Style.FILL);

        float ry = y + 23f;
        p.setColor(ink);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(10.5f);
        p.setTextAlign(Paint.Align.LEFT);
        c.drawText("Total Payable", totX + 12f, ry, p);
        p.setTextAlign(Paint.Align.RIGHT);
        c.drawText(data.optString("totalText", ""), totX + totW - 12f, ry, p);

        ry += 20f;
        p.setColor(muted);
        p.setTypeface(Typeface.DEFAULT);
        p.setTextSize(10f);
        p.setTextAlign(Paint.Align.LEFT);
        c.drawText(data.optString("paidLabel", "Paid Amount"), totX + 12f, ry, p);
        p.setTextAlign(Paint.Align.RIGHT);
        c.drawText(data.optString("paidText", ""), totX + totW - 12f, ry, p);

        if (!payMode.isEmpty()) {
            ry += 15f;
            p.setTextSize(9f);
            p.setTextAlign(Paint.Align.LEFT);
            c.drawText("Payment Mode", totX + 12f, ry, p);
            p.setTextAlign(Paint.Align.RIGHT);
            c.drawText(payMode, totX + totW - 12f, ry, p);
        }

        ry += 14f;
        p.setColor(Color.parseColor("#b9cbc5"));
        p.setStrokeWidth(1f);
        c.drawLine(totX + 12f, ry, totX + totW - 12f, ry, p);

        ry += 22f;
        boolean isPaid = data.optBoolean("isPaid", false);
        p.setColor(isPaid ? green : red);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(13f);
        p.setTextAlign(Paint.Align.LEFT);
        c.drawText("Balance Due", totX + 12f, ry, p);
        p.setTextAlign(Paint.Align.RIGHT);
        c.drawText(data.optString("balanceText", ""), totX + totW - 12f, ry, p);

        // Footer + Signature
        float fy = H - 78f;
        Paint dash = new Paint(Paint.ANTI_ALIAS_FLAG);
        dash.setColor(Color.parseColor("#cbd5d1"));
        dash.setStrokeWidth(1f);
        dash.setPathEffect(new DashPathEffect(new float[]{4f, 4f}, 0));
        c.drawLine(pad, fy, W - pad, fy, dash);

        p.setTextAlign(Paint.Align.LEFT);
        p.setColor(muted);
        p.setTypeface(Typeface.DEFAULT);
        p.setTextSize(9f);
        c.drawText("Generated with RentDiary • Offline Room Rent Ledger", pad, fy + 32f, p);

        p.setColor(muted);
        p.setStrokeWidth(1f);
        c.drawLine(W - pad - 120f, fy + 26f, W - pad, fy + 26f, p);
        p.setTextAlign(Paint.Align.CENTER);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(9f);
        c.drawText(owner.isEmpty() ? "Owner Signature" : owner, W - pad - 60f, fy + 40f, p);

        doc.finishPage(page);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        doc.writeTo(out);
        doc.close();
        return out.toByteArray();
    }

    public static byte[] buildReportPdfBytes(JSONObject data) throws IOException {
        final int W = 595;
        final int H = 842;
        final float pad = 36f;
        final float innerW = W - pad * 2f;

        PdfDocument doc = new PdfDocument();
        PdfDocument.PageInfo info = new PdfDocument.PageInfo.Builder(W, H, 1).create();
        PdfDocument.Page page = doc.startPage(info);
        Canvas c = page.getCanvas();

        int brand = Color.parseColor("#0f766e");
        int ink = Color.parseColor("#10231f");
        int muted = Color.parseColor("#4f6660");
        int border = Color.parseColor("#d4e1dc");
        int soft = Color.parseColor("#f2f7f5");
        int green = Color.parseColor("#15803d");
        int red = Color.parseColor("#b91c1c");
        int amber = Color.parseColor("#b45309");

        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        c.drawColor(Color.WHITE);
        p.setColor(brand);
        c.drawRect(0, 0, W, 12, p);

        float y = 50f;
        p.setColor(brand);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(21f);
        p.setTextAlign(Paint.Align.LEFT);
        c.drawText(data.optString("propertyName", "My Rent Diary"), pad, y, p);

        String owner = data.optString("ownerName", "");
        String ownerPhone = data.optString("ownerPhone", "");
        String propAddr = data.optString("propertyAddress", "");
        if (!owner.isEmpty() || !ownerPhone.isEmpty()) {
            p.setColor(muted);
            p.setTypeface(Typeface.DEFAULT);
            p.setTextSize(9.8f);
            String ownerLine = (!owner.isEmpty() ? "Owner: " + owner : "")
                    + (!owner.isEmpty() && !ownerPhone.isEmpty() ? " • " : "")
                    + (!ownerPhone.isEmpty() ? "Ph: " + ownerPhone : "");
            c.drawText(ownerLine, pad, y + 15f, p);
        }
        if (!propAddr.isEmpty()) {
            p.setColor(muted);
            p.setTypeface(Typeface.DEFAULT);
            p.setTextSize(8.8f);
            String shortAddr = propAddr.length() > 54 ? propAddr.substring(0, 54) + "…" : propAddr;
            c.drawText(shortAddr, pad, y + (!owner.isEmpty() || !ownerPhone.isEmpty() ? 27f : 15f), p);
        }

        p.setTextAlign(Paint.Align.RIGHT);
        p.setColor(ink);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(14f);
        c.drawText("MONTHLY REPORT", W - pad, y - 2f, p);
        p.setColor(muted);
        p.setTypeface(Typeface.DEFAULT);
        p.setTextSize(9.5f);
        c.drawText("Month: " + data.optString("monthLabel", ""), W - pad, y + 14f, p);
        c.drawText("Date: " + data.optString("issuedDate", ""), W - pad, y + 28f, p);

        y += 44f;
        p.setColor(brand);
        p.setStrokeWidth(2f);
        c.drawLine(pad, y, W - pad, y, p);

        y += 18f;
        float kpiW = (innerW - 18f) / 3f;
        String[] labels = {"EXPECTED", "COLLECTED (" + data.optInt("collectedPct", 0) + "%)", "PENDING DUE"};
        String[] vals = {data.optString("expectedText", "₹0"), data.optString("collectedText", "₹0"), data.optString("pendingText", "₹0")};
        int[] colors = {ink, green, data.optBoolean("hasPending", false) ? red : green};
        for (int i = 0; i < 3; i++) {
            float kx = pad + i * (kpiW + 9f);
            RectF box = new RectF(kx, y, kx + kpiW, y + 52f);
            p.setColor(soft);
            c.drawRoundRect(box, 7f, 7f, p);
            p.setStyle(Paint.Style.STROKE);
            p.setColor(border);
            p.setStrokeWidth(1f);
            c.drawRoundRect(box, 7f, 7f, p);
            p.setStyle(Paint.Style.FILL);

            p.setTextAlign(Paint.Align.CENTER);
            p.setColor(muted);
            p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
            p.setTextSize(8f);
            c.drawText(labels[i], kx + kpiW / 2f, y + 18f, p);
            p.setColor(colors[i]);
            p.setTextSize(15f);
            c.drawText(vals[i], kx + kpiW / 2f, y + 40f, p);
        }

        y += 68f;
        p.setTextAlign(Paint.Align.LEFT);
        p.setColor(muted);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        p.setTextSize(9.2f);
        c.drawText(data.optString("roomsSummary", "") + "   •   " + data.optString("billsSummary", ""), pad, y, p);

        y += 14f;
        RectF th = new RectF(pad, y, W - pad, y + 25f);
        p.setColor(brand);
        c.drawRoundRect(th, 5f, 5f, p);
        p.setColor(Color.WHITE);
        p.setTextSize(8.2f);
        p.setTextAlign(Paint.Align.LEFT);
        c.drawText("ROOM", pad + 8f, y + 16f, p);
        c.drawText("RENTER", pad + 72f, y + 16f, p);
        p.setTextAlign(Paint.Align.RIGHT);
        c.drawText("TOTAL", pad + 300f, y + 16f, p);
        c.drawText("PAID", pad + 375f, y + 16f, p);
        c.drawText("BALANCE", pad + 450f, y + 16f, p);
        p.setTextAlign(Paint.Align.CENTER);
        c.drawText("STATUS", W - pad - 34f, y + 16f, p);
        y += 25f;

        JSONArray rows = data.optJSONArray("rows");
        if (rows != null) {
            int max = Math.min(rows.length(), 22);
            for (int i = 0; i < max; i++) {
                JSONObject r = rows.optJSONObject(i);
                if (r == null) continue;
                String st = r.optString("status", "vacant");
                int stColor = "paid".equals(st) ? green : "partial".equals(st) ? amber : "pending".equals(st) ? red : muted;
                p.setColor(ink);
                p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
                p.setTextSize(9.5f);
                p.setTextAlign(Paint.Align.LEFT);
                c.drawText(r.optString("roomNumber", "-"), pad + 8f, y + 17f, p);
                p.setTypeface(Typeface.DEFAULT);
                String tName = r.optString("tenantName", "-");
                if (tName.length() > 22) tName = tName.substring(0, 22) + "…";
                c.drawText(tName, pad + 72f, y + 17f, p);
                p.setTextAlign(Paint.Align.RIGHT);
                c.drawText(r.optString("totalText", "—"), pad + 300f, y + 17f, p);
                p.setColor(green);
                c.drawText(r.optString("paidText", "—"), pad + 375f, y + 17f, p);
                p.setColor("pending".equals(st) || "partial".equals(st) ? red : muted);
                c.drawText(r.optString("balanceText", "—"), pad + 450f, y + 17f, p);
                p.setTextAlign(Paint.Align.CENTER);
                p.setColor(stColor);
                p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
                p.setTextSize(7.6f);
                c.drawText(r.optString("statusLabel", ""), W - pad - 34f, y + 17f, p);
                y += 26f;
                p.setColor(border);
                p.setStrokeWidth(0.8f);
                c.drawLine(pad, y, W - pad, y, p);
            }
        }

        float fy = H - 72f;
        Paint dash = new Paint(Paint.ANTI_ALIAS_FLAG);
        dash.setColor(Color.parseColor("#cbd5d1"));
        dash.setStrokeWidth(1f);
        dash.setPathEffect(new DashPathEffect(new float[]{4f, 4f}, 0));
        c.drawLine(pad, fy, W - pad, fy, dash);
        p.setTextAlign(Paint.Align.LEFT);
        p.setColor(muted);
        p.setTypeface(Typeface.DEFAULT);
        p.setTextSize(9f);
        c.drawText("Generated with RentDiary • Offline Room Rent Ledger", pad, fy + 30f, p);
        p.setStrokeWidth(1f);
        c.drawLine(W - pad - 120f, fy + 24f, W - pad, fy + 24f, p);
        p.setTextAlign(Paint.Align.CENTER);
        p.setTypeface(Typeface.create(Typeface.DEFAULT, Typeface.BOLD));
        c.drawText(owner.isEmpty() ? "Owner Signature" : owner, W - pad - 60f, fy + 38f, p);

        doc.finishPage(page);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        doc.writeTo(out);
        doc.close();
        return out.toByteArray();
    }

    private static List<String> wrap(Paint p, String text, float maxWidth) {
        List<String> lines = new ArrayList<>();
        String[] words = text.split("\\s+");
        StringBuilder current = new StringBuilder();
        for (String w : words) {
            String candidate = current.length() == 0 ? w : current + " " + w;
            if (p.measureText(candidate) > maxWidth && current.length() > 0) {
                lines.add(current.toString());
                current = new StringBuilder(w);
            } else {
                current = new StringBuilder(candidate);
            }
        }
        if (current.length() > 0) lines.add(current.toString());
        return lines;
    }
}
