<?php

namespace App\Mail;

use App\Models\User;
use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Attachment;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class MonthlyReportMail extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(
        public User $owner,
        public array $report
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "{$this->owner->property_name} — Monthly Rent Report ({$this->report['month_label']})",
        );
    }

    public function content(): Content
    {
        return new Content(
            view: 'emails.monthly-report',
        );
    }

    public function attachments(): array
    {
        $pdf = Pdf::loadView('pdf.monthly-report', [
            'owner' => $this->owner,
            'report' => $this->report,
        ])->setPaper('a4', 'portrait');

        $filename = "RentReport_{$this->report['month']}.pdf";

        return [
            Attachment::fromData(fn () => $pdf->output(), $filename)
                ->withMime('application/pdf'),
        ];
    }
}
