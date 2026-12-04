<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

class BrevoMailer
{
    /** Returns null on success, or a short error message. */
    public function send(string $toEmail, string $toName, string $subject, string $html): ?string
    {
        $key  = config('services.brevo.key');
        $from = config('services.brevo.from_address');
        if (! $key || ! $from) {
            return 'Email is not configured (BREVO_API_KEY / MAIL_FROM_ADDRESS).';
        }
        $fromName = config('services.brevo.from_name') ?: 'Cayan Events Ke.';

        try {
            $r = Http::withHeaders(['api-key' => $key])->acceptJson()->timeout(20)
                ->post('https://api.brevo.com/v3/smtp/email', [
                    'sender'      => ['name' => $fromName, 'email' => $from],
                    'replyTo'     => ['name' => $fromName, 'email' => $from],
                    'to'          => [['email' => $toEmail, 'name' => $toName]],
                    'subject'     => $subject,
                    'htmlContent' => $html,
                ]);
        } catch (ConnectionException $e) {
            return 'Could not reach the email service.';
        }

        return $r->successful()
            ? null
            : 'Email service refused the message (HTTP ' . $r->status() . '): ' . ($r->json('message') ?: 'no reason given');
    }

    public function sendCredentials(User $user, string $password, bool $isReset = false): ?string
    {
        $app  = config('services.brevo.from_name') ?: 'Cayan Events Ke.';
        $url  = config('services.brevo.login_url');
        $html = '<p>Hello ' . e($user->name) . ',</p>'
              . '<p>' . ($isReset ? 'Your password was reset.' : 'Your account has been created.') . ' Your login details:</p>'
              . '<table cellpadding="6" style="border-collapse:collapse">'
              . '<tr><td>Sign in at</td><td><a href="' . e($url) . '">' . e($url) . '</a></td></tr>'
              . '<tr><td>Email</td><td><strong>' . e($user->email) . '</strong></td></tr>'
              . '<tr><td>Temporary password</td><td><strong style="font-family:monospace;font-size:16px">' . e($password) . '</strong></td></tr>'
              . '</table>'
              . '<p>Please change this password as soon as you sign in, and do not share it with anyone.</p>'
              . '<p>If you did not expect this email, contact your administrator.</p>'
              . '<p>' . e($app) . '</p>';

        return $this->send($user->email, $user->name, ($isReset ? 'Your password was reset - ' : 'Your account - ') . $app, $html);
    }

    public function sendLoginCode(User $user, string $code): ?string
    {
        $app  = config('services.brevo.from_name') ?: 'Cayan Events Ke.';
        $html = '<p>Hello ' . e($user->name) . ',</p>'
              . '<p>Your sign-in code is:</p>'
              . '<p style="font-size:28px;font-weight:bold;letter-spacing:6px;font-family:monospace">' . e($code) . '</p>'
              . '<p>It expires in 10 minutes. If you did not try to sign in, change your password and tell your administrator.</p>'
              . '<p>' . e($app) . '</p>';

        return $this->send($user->email, $user->name, 'Your sign-in code - ' . $app, $html);
    }
}
