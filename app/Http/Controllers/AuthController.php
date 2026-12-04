<?php
namespace App\Http\Controllers;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use App\Models\User;
use App\Models\AuditLog;

class AuthController extends Controller
{
    public function login(Request $request)
    {
        $request->validate([
            'email'    => 'required|email',
            'password' => 'required',
            'system'   => 'nullable|in:cayan,invoices',
        ]);
        $user = User::where('email', $request->email)->first();
        if (!$user || !Hash::check($request->password, $user->password)) {
            return response()->json(['error' => 'Invalid email or password'], 401);
        }
        if (!$user->verified) {
            return response()->json(['error' => 'Account not verified'], 403);
        }
        $system = $request->input('system', 'cayan');
        if (! in_array($system, $this->systemsFor($user), true)) {
            return response()->json(['error' => 'You do not have access to this system'], 403);
        }
        if ($user->two_factor_enabled) {
            return $this->startChallenge($user, $system);
        }
        $token = $user->createToken('api-token')->plainTextToken;
        AuditLog::record('login', null, null, "Logged in successfully", $request);
        return response()->json([
            'success' => true,
            'token'   => $token,
            'user'    => $this->userArray($user),
        ]);
    }

    public function register(Request $request)
    {
        $request->validate([
            'name'     => 'required|string|max:150',
            'email'    => 'required|email|unique:users',
            'password' => 'required|min:6',
        ]);
        User::create([
            'name'     => $request->name,
            'email'    => $request->email,
            'password' => Hash::make($request->password),
            'role'     => 'user',
            'verified' => false,
        ]);
        return response()->json([
            'success' => true,
            'message' => 'Registration submitted. Admin will verify your account.',
        ], 201);
    }

    public function verify(Request $request)
    {
        return response()->json([
            'valid' => true,
            'user'  => $this->userArray($request->user()),
        ]);
    }

    public function logout(Request $request)
    {
        AuditLog::record('logout', null, null, "Logged out", $request);
        $request->user()->currentAccessToken()->delete();
        return response()->json(['success' => true]);
    }

    public function changePassword(Request $request)
    {
        $request->validate([
            'current_password' => 'required',
            'new_password'     => 'required|min:10|different:current_password',
        ]);
        if (!Hash::check($request->current_password, $request->user()->password)) {
            return response()->json(['error' => 'Current password is incorrect'], 400);
        }
        $request->user()->update([
            'password' => Hash::make($request->new_password),
            'must_change_password' => false,
        ]);
        return response()->json(['success' => true]);
    }

    private function maskEmail(string $email): string
    {
        [$name, $domain] = explode('@', $email, 2) + [1 => ''];
        return substr($name, 0, 1) . str_repeat('*', max(2, strlen($name) - 1)) . '@' . $domain;
    }

    private function startChallenge(User $user, string $system)
    {
        \App\Models\LoginChallenge::where('user_id', $user->id)->delete();

        $code  = (string) random_int(100000, 999999);
        $plain = \Illuminate\Support\Str::random(48);
        $challenge = \App\Models\LoginChallenge::create([
            'user_id'      => $user->id,
            'token_hash'   => hash('sha256', $plain),
            'code_hash'    => Hash::make($code),
            'system'       => $system,
            'attempts'     => 0,
            'resends'      => 0,
            'last_sent_at' => now(),
            'expires_at'   => now()->addMinutes(10),
            'created_at'   => now(),
        ]);

        $error = app(\App\Services\BrevoMailer::class)->sendLoginCode($user, $code);
        if ($error) {
            $challenge->delete();
            \Log::warning("Login code email failed for {$user->email}: {$error}");
            return response()->json(['error' => 'We could not send your verification code. Please try again.'], 503);
        }

        return response()->json([
            'success'    => true,
            'two_factor' => true,
            'challenge'  => $plain,
            'email_hint' => $this->maskEmail($user->email),
        ]);
    }

    public function verifyCode(Request $request)
    {
        $request->validate([
            'challenge' => 'required|string',
            'code'      => 'required|digits:6',
        ]);

        $challenge = \App\Models\LoginChallenge::where('token_hash', hash('sha256', $request->challenge))->first();
        if (! $challenge || $challenge->expires_at->isPast()) {
            if ($challenge) { $challenge->delete(); }
            return response()->json(['error' => 'This code has expired. Please sign in again.', 'code' => 'expired'], 422);
        }

        if (! Hash::check($request->code, $challenge->code_hash)) {
            $challenge->increment('attempts');
            if ($challenge->attempts >= 5) {
                $challenge->delete();
                return response()->json(['error' => 'Too many incorrect codes. Please sign in again.', 'code' => 'expired'], 429);
            }
            return response()->json(['error' => 'Incorrect code. Please try again.'], 422);
        }

        $user   = User::find($challenge->user_id);
        $system = $challenge->system;
        $challenge->delete();

        if (! $user || ! $user->verified || ! in_array($system, $this->systemsFor($user), true)) {
            return response()->json(['error' => 'This account cannot sign in right now.'], 403);
        }

        $token = $user->createToken('api-token')->plainTextToken;
        AuditLog::record('login', null, null, 'Logged in successfully (email code)', $request);
        return response()->json(['success' => true, 'token' => $token, 'user' => $this->userArray($user)]);
    }

    public function resendCode(Request $request)
    {
        $request->validate(['challenge' => 'required|string']);

        $challenge = \App\Models\LoginChallenge::where('token_hash', hash('sha256', $request->challenge))->first();
        if (! $challenge || $challenge->expires_at->isPast()) {
            if ($challenge) { $challenge->delete(); }
            return response()->json(['error' => 'This code has expired. Please sign in again.', 'code' => 'expired'], 422);
        }
        if ($challenge->resends >= 3) {
            return response()->json(['error' => 'Too many codes requested. Please sign in again later.'], 429);
        }
        if ($challenge->last_sent_at->gt(now()->subSeconds(45))) {
            return response()->json(['error' => 'Please wait a moment before requesting another code.'], 429);
        }

        $user = User::find($challenge->user_id);
        $code = (string) random_int(100000, 999999);
        $challenge->update([
            'code_hash'    => Hash::make($code),
            'attempts'     => 0,
            'resends'      => $challenge->resends + 1,
            'last_sent_at' => now(),
            'expires_at'   => now()->addMinutes(10),
        ]);

        $error = app(\App\Services\BrevoMailer::class)->sendLoginCode($user, $code);
        if ($error) {
            \Log::warning("Login code email failed for {$user->email}: {$error}");
            return response()->json(['error' => 'We could not send your verification code. Please try again.'], 503);
        }
        return response()->json(['success' => true]);
    }

    private function systemsFor(User $user): array
    {
        return $user->systems ?? ($user->role === 'admin' ? ['cayan', 'invoices'] : ['cayan']);
    }

    private function userArray(User $user): array
    {
        // Default permissions for admin
        $defaultAdminPerms = [
            'catalog'  => ['view'=>true,'add'=>true,'edit'=>true,'delete'=>true],
            'clients'  => ['view'=>true,'add'=>true,'edit'=>true,'delete'=>true],
            'quotes'   => ['view'=>true,'add'=>true,'edit'=>true,'delete'=>true],
            'users'    => ['view'=>true,'add'=>true,'edit'=>true,'delete'=>true],
            'settings' => ['view'=>true,'edit'=>true],
            'stats'    => ['view'=>true],
        ];

        return [
            'id'          => $user->id,
            'name'        => $user->name,
            'email'       => $user->email,
            'role'        => $user->role,
            'verified'    => $user->verified,
            'systems'     => $this->systemsFor($user),
            'must_change_password' => (bool) $user->must_change_password,
            'two_factor_enabled' => (bool) $user->two_factor_enabled,
            'permissions' => $user->role === 'admin'
                ? $defaultAdminPerms
                : ($user->permissions ?? []),
        ];
    }
}