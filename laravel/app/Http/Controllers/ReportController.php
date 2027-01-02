<?php

namespace App\Http\Controllers;

use App\Mail\MonthlyReportMail;
use App\Services\ReportService;
use Barryvdh\DomPDF\Facade\Pdf;
use Carbon\Carbon;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Mail;
use Illuminate\View\View;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ReportController extends Controller
{
    public function index(Request $request, ReportService $reports): View
    {
        $owner = Auth::user();
        $month = (string) $request->query('month', Carbon::now()->format('Y-m'));
        if (! preg_match('/^\d{4}-\d{2}$/', $month)) {
            $month = Carbon::now()->format('Y-m');
        }
        $monthDate = Carbon::createFromFormat('Y-m', $month)->startOfMonth();
        $report = $reports->build($owner, $month);
        $trend = $reports->trend($owner, $month, 6);
        $maxTrend = max(1, collect($trend)->max(fn ($t) => max($t['expected'], $t['collected'])));

        return view('reports.index', [
            'owner' => $owner,
            'month' => $month,
            'prevMonth' => $monthDate->copy()->subMonth()->format('Y-m'),
            'nextMonth' => $monthDate->copy()->addMonth()->format('Y-m'),
            'currentMonth' => Carbon::now()->format('Y-m'),
            'report' => $report,
            'trend' => $trend,
            'maxTrend' => $maxTrend,
        ]);
    }

    public function whatsapp(Request $request, ReportService $reports): View
    {
        $owner = Auth::user();
        $month = (string) $request->query('month', Carbon::now()->format('Y-m'));
        $report = $reports->build($owner, $month);
        $caption = $reports->whatsappSummary($owner, $report);

        return view('reports.whatsapp', [
            'owner' => $owner,
            'report' => $report,
            'caption' => $caption,
        ]);
    }

    public function downloadPdf(Request $request, ReportService $reports): Response
    {
        $owner = Auth::user();
        $month = (string) $request->query('month', Carbon::now()->format('Y-m'));
        $report = $reports->build($owner, $month);
        $pdf = Pdf::loadView('pdf.monthly-report', [
            'owner' => $owner,
            'report' => $report,
        ])->setPaper('a4', 'portrait');

        return $pdf->download("RentReport_{$month}.pdf");
    }

    public function downloadCsv(Request $request, ReportService $reports): StreamedResponse
    {
        $owner = Auth::user();
        $month = (string) $request->query('month', Carbon::now()->format('Y-m'));
        $report = $reports->build($owner, $month);

        return response()->streamDownload(function () use ($report) {
            $out = fopen('php://output', 'w');
            fwrite($out, "\xEF\xBB\xBF");
            fputcsv($out, ['Month', 'Room', 'Renter', 'Phone', 'Rent', 'Electricity', 'Water/Other', 'Prev Due', 'Total', 'Paid', 'Balance', 'Status']);
            foreach ($report['rows'] as $row) {
                $b = $row['bill'];
                fputcsv($out, [
                    $report['month'],
                    $row['room_number'],
                    $row['tenant_name'],
                    $row['tenant_phone'],
                    $b ? $row['base_rent'] : '',
                    $b ? $row['elec_amount'] : '',
                    $b ? $row['water_other'] : '',
                    $b ? $row['prev_due'] : '',
                    $b ? $row['total'] : '',
                    $b ? $row['paid'] : '',
                    $b ? $row['balance'] : '',
                    strtoupper($row['status']),
                ]);
            }
            fputcsv($out, [
                $report['month'], 'TOTAL', '', '',
                $report['total_rent'], $report['total_elec'], $report['total_water'] + $report['total_other'],
                $report['total_prev_due'], $report['total_expected'], $report['total_collected'], $report['total_pending'], '',
            ]);
            fclose($out);
        }, "rentdiary-report-{$month}.csv", ['Content-Type' => 'text/csv; charset=UTF-8']);
    }

    public function sendEmail(Request $request, ReportService $reports): RedirectResponse
    {
        $owner = Auth::user();
        $month = (string) $request->input('month', Carbon::now()->subMonth()->format('Y-m'));
        $report = $reports->build($owner, $month);

        Mail::to($owner->email)->send(new MonthlyReportMail($owner, $report));
        $owner->update(['last_emailed_report_month' => $month]);

        return back()->with('status', "Monthly report PDF for {$report['month_label']} sent to {$owner->email}!");
    }
}
