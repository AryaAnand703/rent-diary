<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Automatically email last month's PDF rent report on the 1st of every month at 09:00
Schedule::command('rentdiary:send-monthly-reports')->monthlyOn(1, '09:00');
