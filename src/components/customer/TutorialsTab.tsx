import React, { useState } from 'react';
import { ExternalLink, Play, Video } from 'lucide-react';
import type { TutorialDoc } from '../../types';
import { formatTimestamp, resolvePlayableVideoUrl, safeExternalUrl } from '../../utils/format';
import { SafeImage, VideoPlayerModal } from '../common/BrandAndHelpers';

export function TutorialsTab({ tutorials }: { tutorials: TutorialDoc[] }) {
  const [activeVideo, setActiveVideo] = useState<{ title: string; url: string } | null>(null);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-[#0F172A] tracking-tight">Video Tutorials</h1>
        <p className="text-xs sm:text-sm text-[#475569] mt-0.5">
          Step-by-step guides for adding money, checking UIDs, and claiming vouchers.
        </p>
      </div>

      {tutorials.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-10 text-center space-y-2">
          <Video className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-sm font-semibold text-[#0F172A]">No tutorials uploaded yet</p>
          <p className="text-xs text-[#475569]">
            Helpful video tutorials will appear here as soon as they are published.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tutorials.map((tut) => {
            const resolved = resolvePlayableVideoUrl(tut.link);
            const safeLink = safeExternalUrl(resolved.url);
            return (
              <div
                key={tut.id}
                className="rounded-2xl bg-white border border-[#E2E8F0] overflow-hidden flex flex-col"
              >
                <div className="relative aspect-video bg-[#0F172A]">
                  <SafeImage
                    src={tut.thumbnail}
                    alt={tut.title}
                    className="w-full h-full object-cover"
                    fallbackLabel={tut.title}
                    dark
                  />
                  <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                    {resolved.kind === 'direct' ? (
                      <button
                        type="button"
                        onClick={() => setActiveVideo({ title: tut.title, url: tut.link })}
                        className="w-12 h-12 rounded-full bg-white text-[#0F172A] flex items-center justify-center shadow-lg hover:scale-105 transition-transform"
                        aria-label={`Play ${tut.title}`}
                      >
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      </button>
                    ) : (
                      safeLink && (
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-12 h-12 rounded-full bg-white text-[#0F172A] flex items-center justify-center shadow-lg hover:scale-105 transition-transform"
                          aria-label={`Open ${tut.title}`}
                        >
                          <ExternalLink className="w-5 h-5" />
                        </a>
                      )
                    )}
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                  <h3 className="text-sm font-bold text-[#0F172A] line-clamp-2">
                    {tut.title}
                  </h3>
                  <div className="flex items-center justify-between text-[11px] text-[#475569] pt-2 border-t border-[#EBF0F7]">
                    <span>{formatTimestamp(tut.createdAt).split(',')[0]}</span>
                    {resolved.kind === 'direct' ? (
                      <button
                        type="button"
                        onClick={() => setActiveVideo({ title: tut.title, url: tut.link })}
                        className="font-semibold text-[#0284C7] hover:underline"
                      >
                        Play Video
                      </button>
                    ) : (
                      safeLink && (
                        <a
                          href={safeLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-[#0284C7] hover:underline inline-flex items-center gap-1"
                        >
                          <span>Watch</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {activeVideo && (
        <VideoPlayerModal
          title={activeVideo.title}
          rawUrl={activeVideo.url}
          onClose={() => setActiveVideo(null)}
        />
      )}
    </div>
  );
}
