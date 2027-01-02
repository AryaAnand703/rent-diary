<?php

namespace Tests\Feature;

use App\Mail\MonthlyReportMail;
use App\Models\Bill;
use App\Models\Renter;
use App\Models\Room;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class RentDiaryTest extends TestCase
{
    use RefreshDatabase;

    public function test_gmail_register_rejects_non_gmail_and_allows_gmail(): void
    {
        $this->post('/register', [
            'name' => 'Owner',
            'email' => 'owner@yahoo.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
        ])->assertSessionHasErrors('email');

        $this->post('/register', [
            'name' => 'Gupta Ji',
            'property_name' => 'Gupta Lodge',
            'email' => 'gupta@gmail.com',
            'password' => 'secret123',
            'password_confirmation' => 'secret123',
            'recovery_pin' => '4321',
        ])->assertRedirect('/');

        $this->assertAuthenticated();
        $this->assertDatabaseHas('users', [
            'email' => 'gupta@gmail.com',
            'property_name' => 'Gupta Lodge',
        ]);
    }

    public function test_full_room_renter_aadhaar_bill_pdf_and_email_workflow(): void
    {
        Storage::fake('local');
        Mail::fake();

        $user = User::create([
            'name' => 'Rajesh Sharma',
            'property_name' => 'Sunrise Residency',
            'owner_phone' => '9876543210',
            'property_address' => 'Main Road, Patna',
            'email' => 'rajesh@gmail.com',
            'password' => 'secret123',
        ]);

        $this->actingAs($user);

        // 1. Create room
        $this->post('/rooms', [
            'number' => '101',
            'floor' => 'Ground',
            'type' => '1BHK',
            'base_rent' => 7000,
            'elec_rate' => 8,
            'water_charge' => 200,
            'last_meter_reading' => 1000,
        ])->assertRedirect('/rooms');

        $room = Room::firstOrFail();

        // 2. Add renter with address and Aadhaar upload
        $this->post("/rooms/{$room->id}/renter", [
            'name' => 'Amit Verma',
            'phone' => '9876501234',
            'address' => '42 Station Road, Patna',
            'deposit' => 14000,
            'occupants' => 2,
            'aadhaar_front' => UploadedFile::fake()->create('aadhaar-front.pdf', 12, 'application/pdf'),
        ])->assertRedirect();

        $renter = Renter::firstOrFail();
        $this->assertNotNull($renter->aadhaar_front_path);
        Storage::disk('local')->assertExists($renter->aadhaar_front_path);

        // 3. Create bill (1050 - 1000 = 50 units * 8 = 400 elec + 7000 + 200 = 7600)
        $this->post('/bills', [
            'room_id' => $room->id,
            'month' => '2026-12',
            'base_rent' => 7000,
            'prev_meter' => 1000,
            'curr_meter' => 1050,
            'elec_rate' => 8,
            'water_charge' => 200,
            'paid_amount' => 5000,
            'payment_mode' => 'UPI',
        ])->assertRedirect('/?month=2026-12');

        $bill = Bill::firstOrFail();
        $this->assertEquals(50.0, (float) $bill->elec_units);
        $this->assertEquals(400.0, (float) $bill->elec_amount);
        $this->assertEquals(7600.0, (float) $bill->total);
        $this->assertEquals(2600.0, (float) $bill->balance);
        $this->assertEquals('partial', $bill->status);

        // 4. All key pages render 200 OK
        foreach (['/', '/rooms', '/renters', "/renters/{$renter->id}", '/reports?month=2026-12', '/reports/whatsapp?month=2026-12', "/bills/{$bill->id}/whatsapp", '/settings'] as $uri) {
            $this->get($uri)->assertOk();
        }

        // 5. Real DomPDF downloads
        $billPdf = $this->get("/bills/{$bill->id}/pdf");
        $billPdf->assertOk();
        $this->assertStringStartsWith('%PDF-', $billPdf->getContent());

        $repPdf = $this->get('/reports/pdf?month=2026-12');
        $repPdf->assertOk();
        $this->assertStringStartsWith('%PDF-', $repPdf->getContent());

        // 6. Automated monthly email Artisan command
        $this->artisan('rentdiary:send-monthly-reports', ['--month' => '2026-12'])->assertSuccessful();
        Mail::assertSent(MonthlyReportMail::class, fn ($m) => $m->hasTo('rajesh@gmail.com'));
    }

    public function test_other_owner_cannot_access_private_aadhaar_or_bills(): void
    {
        $ownerA = User::create(['name' => 'A', 'email' => 'a@gmail.com', 'password' => 'secret123']);
        $ownerB = User::create(['name' => 'B', 'email' => 'b@gmail.com', 'password' => 'secret123']);

        $room = $ownerA->rooms()->create(['number' => '101', 'type' => 'Room', 'base_rent' => 5000]);
        $renter = $ownerA->renters()->create(['user_id' => $ownerA->id, 'room_id' => $room->id, 'name' => 'Secret']);

        $this->actingAs($ownerB)->get("/renters/{$renter->id}")->assertForbidden();
        $this->actingAs($ownerB)->delete("/rooms/{$room->id}")->assertForbidden();
    }
}
