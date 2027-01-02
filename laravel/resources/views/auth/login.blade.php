<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>RentDiary — Sign In with Gmail</title>
    <link rel="stylesheet" href="{{ asset('css/rentdiary.css') }}">
</head>
<body>
    @php $activeTab = old('tab', $tab ?? 'login'); @endphp
    <div class="auth-screen">
        <div class="auth-card">
            <div class="brand-group">
                <div class="brand-mark" style="width:48px;height:48px;font-size:1.25rem;">R</div>
                <div>
                    <h1 style="font-size:1.3rem;color:var(--brand-strong);">RentDiary</h1>
                    <div class="hint">Sign in with Gmail to manage your room rent diary</div>
                </div>
            </div>

            @if (session('status'))
                <div class="flash">{{ session('status') }}</div>
            @endif
            @if ($errors->any())
                <div class="flash flash-error">
                    @foreach ($errors->all() as $error)
                        <div>{{ $error }}</div>
                    @endforeach
                </div>
            @endif

            @if ($activeTab !== 'forgot')
                <div class="auth-tabs">
                    <a href="{{ route('login') }}" class="{{ $activeTab === 'login' ? 'active' : '' }}">Log In</a>
                    <a href="{{ route('register') }}" class="{{ $activeTab === 'register' ? 'active' : '' }}">Register</a>
                </div>
            @endif

            @if ($activeTab === 'login')
                <form method="POST" action="{{ route('login.post') }}" class="form-grid">
                    @csrf
                    <div class="field">
                        <label for="email">Gmail Address *</label>
                        <input type="email" id="email" name="email" value="{{ old('email') }}" placeholder="yourname@gmail.com" required autofocus>
                    </div>
                    <div class="field">
                        <label for="password">Password *</label>
                        <input type="password" id="password" name="password" placeholder="Enter password" required>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.82rem;">
                        <label style="display:flex;align-items:center;gap:0.4rem;">
                            <input type="checkbox" name="remember" value="1" checked> Keep me logged in
                        </label>
                        <a href="{{ route('password.forgot') }}" style="color:var(--brand-strong);font-weight:600;">Forgot Password?</a>
                    </div>
                    <button type="submit" class="btn btn-primary" style="width:100%;">Log In with Gmail</button>
                </form>
            @elseif ($activeTab === 'register')
                <form method="POST" action="{{ route('register.post') }}" class="form-grid">
                    @csrf
                    <div class="field">
                        <label for="name">Owner Full Name *</label>
                        <input type="text" id="name" name="name" value="{{ old('name') }}" placeholder="e.g. Rajesh Sharma" required autofocus>
                    </div>
                    <div class="field">
                        <label for="property_name">Building / Lodge Name</label>
                        <input type="text" id="property_name" name="property_name" value="{{ old('property_name') }}" placeholder="e.g. Gupta Lodge">
                    </div>
                    <div class="field">
                        <label for="reg-email">Gmail Address *</label>
                        <span class="hint">Must end with @gmail.com</span>
                        <input type="email" id="reg-email" name="email" value="{{ old('email') }}" placeholder="yourname@gmail.com" required>
                    </div>
                    <div class="form-row-2">
                        <div class="field">
                            <label for="reg-password">Password *</label>
                            <input type="password" id="reg-password" name="password" minlength="6" required>
                        </div>
                        <div class="field">
                            <label for="password_confirmation">Confirm *</label>
                            <input type="password" id="password_confirmation" name="password_confirmation" minlength="6" required>
                        </div>
                    </div>
                    <div class="field">
                        <label for="recovery_pin">4-Digit Recovery PIN (optional)</label>
                        <input type="text" id="recovery_pin" name="recovery_pin" maxlength="4" pattern="[0-9]{4}" placeholder="e.g. 1234">
                    </div>
                    <button type="submit" class="btn btn-primary" style="width:100%;">Create Account with Gmail</button>
                </form>
            @else
                <form method="POST" action="{{ route('password.reset.pin') }}" class="form-grid">
                    @csrf
                    <div class="info-box">Reset your password using your registered Gmail and <strong>4-digit Recovery PIN</strong>.</div>
                    <div class="field">
                        <label for="f-email">Registered Gmail *</label>
                        <input type="email" id="f-email" name="email" value="{{ old('email') }}" placeholder="yourname@gmail.com" required>
                    </div>
                    <div class="field">
                        <label for="f-pin">4-Digit Recovery PIN *</label>
                        <input type="text" id="f-pin" name="recovery_pin" maxlength="4" pattern="[0-9]{4}" required>
                    </div>
                    <div class="field">
                        <label for="f-pw">New Password *</label>
                        <input type="password" id="f-pw" name="password" minlength="6" required>
                    </div>
                    <button type="submit" class="btn btn-primary" style="width:100%;">Reset Password &amp; Log In</button>
                    <a href="{{ route('login') }}" style="text-align:center;color:var(--brand-strong);font-size:0.84rem;font-weight:600;">Back to Log In</a>
                </form>
            @endif

            <div class="hint" style="text-align:center;">Secured with Laravel Bcrypt hashing &bull; Access your rent diary from any device</div>
        </div>
    </div>
</body>
</html>
