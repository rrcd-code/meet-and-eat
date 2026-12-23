# Arquivos de teste do validador de áudio (`../mp4.ts`)

Todos sintéticos: tons senoidais gerados pelo ffmpeg (sem voz, sem dado pessoal). Recriar:

```sh
ffmpeg -f lavfi -i "sine=frequency=440:sample_rate=44100:duration=3" -ac 1 -c:a aac -b:a 64k ffmpeg-aaclc-44k-mono.m4a
ffmpeg -f lavfi -i "sine=frequency=330:sample_rate=48000:duration=3" -ac 1 -c:a aac -b:a 64k -movflags +faststart ffmpeg-aaclc-48k-mono-faststart.m4a
ffmpeg -f lavfi -i "sine=frequency=440:sample_rate=44100:duration=3" -ac 1 -c:a aac -b:a 64k -movflags frag_keyframe+empty_moov ffmpeg-fragmented.m4a
ffmpeg -f lavfi -i "sine=…:duration=3" -f lavfi -i "sine=…:duration=3" -map 0 -map 1 -ac 1 -c:a aac -b:a 64k ffmpeg-two-tracks.m4a
ffmpeg -f lavfi -i "sine=…:sample_rate=44100:duration=3" -ac 2 -c:a aac -b:a 96k ffmpeg-stereo.m4a
ffmpeg -f lavfi -i "sine=…:sample_rate=22050:duration=3" -ac 1 -c:a aac -b:a 48k ffmpeg-22k.m4a
```

**PENDENTE (M9-B/M9-C):** acrescentar aqui uma gravação real do app (Android, `expo-audio`, tom ou silêncio
sintético) e o app precisa gravar exatamente o perfil aceito: AAC-LC mono, 44,1 ou 48 kHz, ~64 kbps, contêiner
MP4/M4A não fragmentado com um único `mdat`.
