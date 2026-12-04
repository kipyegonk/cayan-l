<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class LoginChallenge extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'user_id', 'token_hash', 'code_hash', 'system',
        'attempts', 'resends', 'last_sent_at', 'expires_at', 'created_at',
    ];

    protected $casts = [
        'last_sent_at' => 'datetime',
        'expires_at'   => 'datetime',
        'created_at'   => 'datetime',
    ];
}
