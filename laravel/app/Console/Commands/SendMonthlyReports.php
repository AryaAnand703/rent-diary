<?php

namespace App\Console\Commands;

use App\Mail\MonthlyReportMail;
use App\Models\User;
use App\Services\ReportService;
use Carbon\Carbon;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Mail;

class SendMonthlyReports extends Command
{
    protected $signature = 'rentdiary:send-monthly-reports {--month= : Month in YYYY-MM format (defaults to last month)}';

    protected $description = 'Automatically email last month\'s PDF rent report to every owner with auto-email enabled';

    public function handle(ReportService $reports): int
    {
        $month = $this->option('month') ?: Carbon::now()->subMonth()->format('Y-m');
        if (! preg_match('/^\d{4}-\d{2}$/', $month)) {
            $this->error("Invalid month format: {$month}. Expected YYYY-MM.");

            return self::FAILURE;
        }

        $owners = User::where('auto_email_report', true)->get();
        $sent = 0;

        foreach ($owners as $owner) {
            if ($owner->last_emailed_report_month === $month && ! $this->option('month')) {
                continue;
            }
            if (! $owner->bills()->where('month', $month)->exists()) {
                continue;
            }

            $report = $reports->build($owner, $month);
            Mail::to($owner->email)->send(new MonthlyReportMail($owner, $report));

            $owner->update(['last_emailed_report_month' => $month]);
            $this->info("Sent {$month} report PDF to {$owner->email}");
            $sent++;
        }

        $this->info("Done. Sent {$sent} monthly report email(s) for {$month}.");

        return self::SUCCESS;
    }
}
