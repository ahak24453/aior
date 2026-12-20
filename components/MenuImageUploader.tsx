'use client';

import { useState, type ChangeEvent } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Upload, Loader2, Image as ImageIcon, CheckCircle2 } from 'lucide-react';

export interface MenuImageUploaderProps {
  restaurantId?: string;
  currentImageUrl?: string | null;
  onImageChange?: (url: string | null) => void;
  rtl?: boolean;

  value?: string | null;
  onChange?: (url: string) => void;
  bucket?: string;
  folder?: 'logos' | 'menu-images' | (string & {});
  storagePath?: string;
  returnPath?: boolean;
  label?: string;
  accept?: string;
  maxSizeMb?: number;
  className?: string;
}

const DEFAULT_BUCKET = 'restaurant-media';
const DEFAULT_FOLDER = 'menu-images';

function getUploaderSupabase(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

export default function MenuImageUploader({
  restaurantId,
  currentImageUrl,
  onImageChange,
  rtl = false,
  value,
  onChange,
  bucket = DEFAULT_BUCKET,
  folder = DEFAULT_FOLDER,
  storagePath,
  returnPath = false,
  label,
  accept = 'image/*',
  maxSizeMb = 4,
  className = '',
}: MenuImageUploaderProps) {
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activeImageUrl =
    currentImageUrl !== undefined ? currentImageUrl : value ?? null;

  const buttonLabel = label || (rtl ? 'رفع صورة' : 'Upload Photo');

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    if (!file.type.startsWith('image/')) {
      setErrorMsg(
        rtl ? 'يرجى اختيار ملف صورة صالح.' : 'Please select a valid image file.'
      );
      return;
    }

    if (file.size > maxSizeMb * 1024 * 1024) {
      setErrorMsg(
        rtl
          ? `حجم الصورة يجب أن يكون أقل من ${maxSizeMb}MB.`
          : `Image size must be under ${maxSizeMb}MB.`
      );
      return;
    }

    const supabase = getUploaderSupabase();
    if (!supabase) {
      setErrorMsg(
        rtl
          ? 'إعدادات التخزين في Supabase غير متوفرة.'
          : 'Supabase storage is not configured.'
      );
      return;
    }

    setUploading(true);
    try {
      const targetBucket = bucket?.trim() || DEFAULT_BUCKET;
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const cleanFolder =
        folder?.trim().replace(/^\/+|\/+$/g, '') || DEFAULT_FOLDER;
      const prefix = restaurantId
        ? `${cleanFolder}/${restaurantId}`
        : cleanFolder;

      const filePath =
        storagePath?.trim().replace(/^\/+/, '') ||
        `${prefix}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from(targetBucket)
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: true,
          contentType: file.type,
        });

      if (uploadError) throw uploadError;

      let outputValue: string | null = null;
      if (returnPath) {
        outputValue = filePath;
      } else {
        const { data: publicData } = supabase.storage
          .from(targetBucket)
          .getPublicUrl(filePath);
        outputValue = publicData?.publicUrl || null;
      }

      if (outputValue) {
        onImageChange?.(outputValue);
        onChange?.(outputValue);
      }
    } catch (err) {
      setErrorMsg(
        (err as { message?: string })?.message ||
          (rtl ? 'فشل رفع الصورة.' : 'Upload failed.')
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex items-center gap-3 flex-wrap">
        {activeImageUrl ? (
          <img
            src={activeImageUrl}
            alt="Preview"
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
          <span>
            {uploading
              ? rtl
                ? 'جاري الرفع...'
                : 'Uploading...'
              : buttonLabel}
          </span>
          <input
            type="file"
            accept={accept}
            onChange={handleFileChange}
            disabled={uploading}
            className="sr-only"
          />
        </label>

        {activeImageUrl && !uploading && (
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-500">
            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden />
            <span>{rtl ? 'تم الحفظ' : 'Saved'}</span>
          </span>
        )}
      </div>

      {errorMsg && (
        <p className="text-[11px] font-bold text-rose-500">{errorMsg}</p>
      )}
    </div>
  );
}