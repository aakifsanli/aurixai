# AurixAI — Render sürümü

## Render ayarları
- New > Web Service
- Bu GitHub deposunu bağla
- Runtime: Node
- Build Command: `npm install`
- Start Command: `npm start`
- Instance Type: Free (hesapta mevcutsa)

## Environment Variable
- Key: `ANTHROPIC_API_KEY`
- Value: Anthropic Console'dan aldığın API anahtarı

API anahtarını dosyalara veya GitHub'a koyma.

## Not
Bu sürüm, gönderdiğin Cloudflare Worker API mantığını Node.js HTTP sunucusuna taşır. Anthropic API kullanımı ayrıca ücretli olabilir. Render ücretsiz servisleri boşta kaldığında uykuya geçebilir.
