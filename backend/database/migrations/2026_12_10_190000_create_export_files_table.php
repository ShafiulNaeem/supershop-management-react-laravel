<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** CMN-03: exports are written to storage by the server, then downloaded by the browser. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('export_files', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('title', 200);
            $table->string('file_name', 200);
            $table->string('format', 10);
            $table->string('path');
            $table->unsignedBigInteger('size')->default(0);
            $table->unsignedInteger('rows')->default(0);
            $table->timestamp('created_at')->useCurrent()->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('export_files');
    }
};
