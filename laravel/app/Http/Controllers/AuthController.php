<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\View\View;

class AuthController extends Controller
{
    public function showLogin(): View
    {
        return view('auth.login', ['tab' => 'login']);
    }

    public function showRegister(): View
    {
        return view('auth.login', ['tab' => 'register']);
    }

    public function showForgot(): View
    {
        return view('auth.login', ['tab' => 'forgot']);
    }

    public function login(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'regex:/^[a-zA-Z0-9._%+-]+@gmail\.com$/i'],
            'password' => ['required', 'string'],
        ], [
            'email.regex' => 'Please enter a valid Gmail address (ending with @gmail.com).',
        ]);

        $email = strtolower(trim($data['email']));
        $remember = $request->boolean('remember');

        if (Auth::attempt(['email' => $email, 'password' => $data['password']], $remember)) {
            $request->session()->regenerate();

            return redirect()->route('diary.index')->with('status', 'Welcome back, '.Auth::user()->name.'!');
        }

        return back()
            ->withErrors(['email' => 'Incorrect Gmail or password.'])
            ->withInput(['email' => $email, 'tab' => 'login']);
    }

    public function register(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:120'],
            'property_name' => ['nullable', 'string', 'max:140'],
            'email' => ['required', 'email', 'regex:/^[a-zA-Z0-9._%+-]+@gmail\.com$/i', 'unique:users,email'],
            'password' => ['required', 'string', 'min:6', 'confirmed'],
            'recovery_pin' => ['nullable', 'regex:/^\d{4}$/'],
        ], [
            'email.regex' => 'Please register using a Gmail address (ending with @gmail.com).',
            'email.unique' => 'This Gmail is already registered. Please log in instead.',
            'recovery_pin.regex' => 'Recovery PIN must be exactly 4 digits.',
        ]);

        $user = User::create([
            'name' => trim($data['name']),
            'property_name' => trim($data['property_name'] ?? '') ?: 'My Rent Diary',
            'email' => strtolower(trim($data['email'])),
            'password' => $data['password'],
            'recovery_pin_hash' => ! empty($data['recovery_pin']) ? Hash::make($data['recovery_pin']) : null,
        ]);

        Auth::login($user, true);
        $request->session()->regenerate();

        return redirect()->route('diary.index')->with('status', "Account created for {$user->email}!");
    }

    public function resetWithPin(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'email' => ['required', 'email', 'regex:/^[a-zA-Z0-9._%+-]+@gmail\.com$/i'],
            'recovery_pin' => ['required', 'regex:/^\d{4}$/'],
            'password' => ['required', 'string', 'min:6'],
        ], [
            'recovery_pin.regex' => 'Enter your 4-digit recovery PIN.',
        ]);

        $user = User::where('email', strtolower(trim($data['email'])))->first();
        if (! $user || ! $user->recovery_pin_hash || ! Hash::check($data['recovery_pin'], $user->recovery_pin_hash)) {
            return back()
                ->withErrors(['email' => 'Gmail or 4-digit recovery PIN did not match.'])
                ->withInput(['email' => $data['email'], 'tab' => 'forgot']);
        }

        $user->update(['password' => $data['password']]);
        Auth::login($user, true);
        $request->session()->regenerate();

        return redirect()->route('diary.index')->with('status', 'Password reset! You are now signed in.');
    }

    public function logout(Request $request): RedirectResponse
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('login')->with('status', 'Logged out successfully.');
    }
}
