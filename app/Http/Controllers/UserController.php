<?php
namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Str;
use App\Models\User;
use App\Models\AuditLog;

class UserController extends Controller
{
    // Default permission sets per role
    private function defaultPermissions(string $role): array
    {
        if ($role === 'admin') {
            return [
                'catalog'  => ['view'=>true,'add'=>true,'edit'=>true,'delete'=>true],
                'clients'  => ['view'=>true,'add'=>true,'edit'=>true,'delete'=>true],
                'quotes'   => ['view'=>true,'add'=>true,'edit'=>true,'delete'=>true],
                'users'    => ['view'=>true,'add'=>true,'edit'=>true,'delete'=>true],
                'settings' => ['view'=>true,'edit'=>true],
                'stats'    => ['view'=>true],
            ];
        }
        // Default staff: view + add only, no delete
        return [
            'catalog'  => ['view'=>true,'add'=>false,'edit'=>false,'delete'=>false],
            'clients'  => ['view'=>true,'add'=>true,'edit'=>true,'delete'=>false],
            'quotes'   => ['view'=>true,'add'=>true,'edit'=>true,'delete'=>false],
            'users'    => ['view'=>false,'add'=>false,'edit'=>false,'delete'=>false],
            'settings' => ['view'=>false,'edit'=>false],
            'stats'    => ['view'=>true],
        ];
    }

    public function index()
    {
        return response()->json(
            User::select('id','name','email','phone','job_title','department','role','permissions','systems','must_change_password','two_factor_enabled','verified','created_at')
                ->orderBy('id')->get()
                ->map(function($u) {
                    $u->permissions = $u->permissions ?? $this->defaultPermissions($u->role);
                    return $u;
                })
        );
    }

    public function store(Request $request)
    {
        $request->validate([
            'name'       => 'required|string|max:255',
            'email'      => 'required|email|unique:users',
            'role'       => 'required|in:admin,user',
            'phone'      => 'nullable|string|max:50',
            'job_title'  => 'nullable|string|max:100',
            'department' => 'nullable|string|max:100',
            'systems'    => 'nullable|array',
            'systems.*'  => 'in:cayan,invoices',
        ]);

        // Auto-generate a strong password
        $plainPassword = Str::random(10);

        $permissions = $request->input('permissions', $this->defaultPermissions($request->role));

        $user = User::create([
            'name'        => $request->name,
            'email'       => $request->email,
            'password'    => Hash::make($plainPassword),
            'role'        => $request->role,
            'phone'       => $request->phone,
            'job_title'   => $request->job_title,
            'department'  => $request->department,
            'permissions' => $permissions,
            'verified'    => true,
            'systems'     => array_values($request->input('systems') ?: ['cayan']),
            'must_change_password' => true,
        ]);

        // The temporary password is never written to the logs

        // Email the login through Brevo (HTTPS API; SMTP is blocked on Render's free plan)
        $error = app(\App\Services\BrevoMailer::class)->sendCredentials($user, $plainPassword);
        if ($error) {
            \Log::warning("Welcome email failed for {$user->email}: {$error}");
        }

        AuditLog::record('create','users','User: '.$user->email,'Created new user' . ($error ? ' (email failed)' : ' (login emailed)'),$request);

        $response = ['success' => true, 'id' => $user->id, 'email_sent' => ! $error];
        if ($error) {
            // Only when the email could not be sent does the admin see the password, to pass on by hand
            $response['temp_password'] = $plainPassword;
        }
        return response()->json($response, 201);
    }

    public function update(Request $request, User $user)
    {
        $data = $request->only(['name','email','role','phone','job_title','department','verified','must_change_password','two_factor_enabled']);
        if ($request->filled('password')) {
            $data['password'] = Hash::make($request->password);
            $data['must_change_password'] = true;
        }
        if ($request->has('permissions')) {
            $data['permissions'] = $request->permissions;
        }
        if ($request->has('systems')) {
            $data['systems'] = array_values(array_intersect((array) $request->systems, ['cayan', 'invoices']));
        }
        $user->update($data);
        AuditLog::record('update','users','User: '.$user->email,'Updated user',$request);
        return response()->json(['success' => true]);
    }

    public function destroy(Request $request, User $user)
    {
        if ($user->id === $request->user()->id) {
            return response()->json(['error' => 'Cannot delete yourself'], 400);
        }
        $user->delete();
        AuditLog::record('delete','users','User: '.$user->email,'Deleted user',$request);
        return response()->json(['success' => true]);
    }

    public function resetPassword(Request $request, User $user)
    {
        $plain = Str::random(12);
        $user->update(['password' => Hash::make($plain), 'must_change_password' => true]);
        $user->tokens()->delete(); // sign them out everywhere

        $error = app(\App\Services\BrevoMailer::class)->sendCredentials($user, $plain, true);
        AuditLog::record('update','users','User: '.$user->email,'Password reset' . ($error ? ' (email failed)' : ' (emailed)'),$request);

        $response = ['success' => true, 'email_sent' => ! $error];
        if ($error) {
            $response['temp_password'] = $plain;
        }
        return response()->json($response);
    }
}