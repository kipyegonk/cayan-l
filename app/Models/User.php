<?php
namespace App\Models;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;

class User extends Authenticatable
{
    use HasApiTokens, Notifiable;

    protected $fillable = [
        'name','email','password','role','verified',
        'phone','job_title','department','permissions','systems','must_change_password','two_factor_enabled',
    ];
    protected $hidden = ['password','remember_token'];
    protected $casts  = [
        'verified'    => 'boolean',
        'password'    => 'hashed',
        'permissions' => 'array',
        'systems'     => 'array',
        'must_change_password' => 'boolean',
        'two_factor_enabled' => 'boolean',
    ];

    public function isAdmin(): bool { return $this->role === 'admin'; }

    public function hasPermission(string $module, string $action): bool
    {
        if ($this->role === 'admin') return true;
        return (bool) ($this->permissions[$module][$action] ?? false);
    }
}