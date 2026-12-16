'use client';

import { useState, type ChangeEvent } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Upload, Loader2, Image as ImageIcon, CheckCircle2 } from 'lucide-react';

interface MenuImageUploaderProps {
  value?: string | null;
  onChange: (url: string) => void;
  bucket?: string;
  folder?: string;
  label?: string;
  accept?: string;
  maxSizeMb?: number;
  className?: string;
}

function getUploaderSupabase(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key);
}

export default function MenuImageUploader({
  value,
  onChange,
  bucket = 'restaurant-media',
  folder = 'staff-faces',
  label = 'Upload Photo',
  accept = 'image/*',
  maxSizeMb = 4,
  className = '',
}: MenuImageUploaderProps) {
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file.');
      return;
    }

    if (file.size > maxSizeMb * 1024 * 1024) {
      setErrorMsg(`Image size must be under ${maxSizeMb}MB.`);
      return;
    }

    const supabase = getUploaderSupabase();
    if (!supabase) {
      setErrorMsg('Supabase storage is not configured.');
      return;
    }

    setUploading(true);
    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const filePath = `${folder}/${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: false,
          contentType: file.type,
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = supabase.storage
        .from(bucket)
        .getPublicUrl(filePath);

      if (publicData?.publicUrl) {
        onChange(publicData.publicUrl);
      }
    } catch (err) {
      setErrorMsg((err as { message?: string })?.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center gap-3 flex-wrap">
        {value ? (
          <img
            src={value}
            alt="Uploaded reference"
            className="w-12 h-12 rounded-2xl object-cover border border-[rgb(var(--line)/0.15)] shrink-0"
          />
        ) : (
          <div className="w-12 h-12 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
            <ImageIcon
              className="w-5 h-5 text-[rgb(var(--muted))]"
              aria-hidden
            />
          </div>
        )}

        <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 text-xs font-bold cursor-pointer transition">
          {uploading ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
          ) : (
            <Upload className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
          )}
          <span>{uploading ? 'Uploading...' : label}</span>
          <input
            type="file"
            accept={accept}
            onChange={handleFileChange}
            disabled={uploading}
            className="sr-only"
          />
        </label>

        {value && !uploading && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-500">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
            <span>Saved</span>
          </span>
        )}
      </div>

      {errorMsg && (
        <p className="text-[11px] font-bold text-rose-500">{errorMsg}</p>
      )}
    </div>
  );
}