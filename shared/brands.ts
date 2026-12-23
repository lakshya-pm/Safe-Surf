/**
 * Names that phishing pages borrow, with the domains that really belong to
 * them. `words` are matched as whole words in a hostname; words of six letters
 * or more are also matched inside longer words ("paypalsecure").
 *
 * Indian banks have moved to .bank.in, which only regulated banks can
 * register: https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=12837
 */
export type Brand = { name: string; words: string[]; domains: string[] };

export const BRANDS: Brand[] = [
  { name: 'State Bank of India', words: ['sbi', 'onlinesbi', 'yonosbi', 'sbicard'], domains: ['sbi.co.in', 'onlinesbi.sbi', 'onlinesbi.com', 'sbicard.com', 'sbi'] },
  { name: 'HDFC Bank', words: ['hdfc', 'hdfcbank'], domains: ['hdfcbank.com', 'hdfc.com', 'hdfclife.com', 'hdfcergo.com', 'hdfcsec.com', 'hdfcfund.com', 'hdfcsky.com'] },
  { name: 'ICICI Bank', words: ['icici', 'icicibank'], domains: ['icicibank.com', 'icicidirect.com', 'iciciprulife.com', 'icicilombard.com', 'icicipruamc.com'] },
  { name: 'Axis Bank', words: ['axisbank'], domains: ['axisbank.com', 'axisbank.co.in'] },
  { name: 'Kotak Mahindra Bank', words: ['kotak', 'kotakbank'], domains: ['kotak.com', 'kotakbank.com', 'kotaksecurities.com', 'kotakmf.com', 'kotaklife.com'] },
  { name: 'Punjab National Bank', words: ['pnb', 'pnbindia'], domains: ['pnbindia.in', 'netpnb.com', 'pnb.com.ph', 'pnbhousing.com'] },
  { name: 'Bank of Baroda', words: ['bankofbaroda', 'bobworld'], domains: ['bankofbaroda.in', 'bankofbaroda.com', 'bobworld.com'] },
  { name: 'Paytm', words: ['paytm'], domains: ['paytm.com', 'paytm.in', 'paytmbank.com', 'paytmmoney.com', 'paytmpayments.com'] },
  { name: 'PhonePe', words: ['phonepe'], domains: ['phonepe.com'] },
  { name: 'BHIM / UPI', words: ['upi', 'bhim', 'npci'], domains: ['npci.org.in', 'bhimupi.org.in', 'upichalega.com'] },
  { name: 'Flipkart', words: ['flipkart'], domains: ['flipkart.com', 'flipkart.net', 'shopsy.in'] },
  { name: 'Meesho', words: ['meesho'], domains: ['meesho.com', 'meesho.io'] },
  { name: 'Amazon', words: ['amazon'], domains: ['amazon.com', 'amazon.in', 'amazon.co.uk', 'amazon.jobs', 'amazon.science', 'amazonaws.com', 'aboutamazon.com', 'aboutamazon.in', 'media-amazon.com', 'amazonpay.in'] },
  { name: 'IRCTC', words: ['irctc'], domains: ['irctc.co.in', 'irctc.com', 'irctctourism.com'] },
  { name: 'Aadhaar (UIDAI)', words: ['aadhaar', 'aadhar', 'uidai'], domains: ['uidai.gov.in'] },
  { name: 'Income Tax Department', words: ['incometax', 'incometaxindia', 'efiling'], domains: ['incometax.gov.in', 'incometaxindia.gov.in'] },
  { name: 'EPFO', words: ['epfo', 'epfindia'], domains: ['epfindia.gov.in'] },
  { name: 'India Post', words: ['indiapost', 'indianpost'], domains: ['indiapost.gov.in', 'ippbonline.com'] },
  { name: 'FASTag', words: ['fastag'], domains: ['fastag.org', 'ihmcl.co.in'] },
  { name: 'Jio', words: ['jio', 'myjio'], domains: ['jio.com', 'jiomart.com', 'jiocinema.com', 'jiosaavn.com', 'jiohotstar.com'] },
  { name: 'Airtel', words: ['airtel'], domains: ['airtel.in', 'airtel.com', 'airtelxstream.in'] },
  { name: 'Zerodha', words: ['zerodha'], domains: ['zerodha.com', 'zerodha.net'] },
  { name: 'PayPal', words: ['paypal'], domains: ['paypal.com', 'paypal.me', 'paypalobjects.com'] },
  { name: 'Microsoft', words: ['microsoft', 'office365', 'onedrive', 'outlook', 'sharepoint'], domains: ['microsoft.com', 'office.com', 'office365.com', 'live.com', 'outlook.com', 'onedrive.com', 'sharepoint.com', 'microsoftonline.com', 'microsoft365.com', 'cloud.microsoft'] },
  { name: 'Apple', words: ['apple', 'icloud', 'appleid'], domains: ['apple.com', 'icloud.com', 'apple.news'] },
  { name: 'Google', words: ['google', 'gmail'], domains: ['google.com', 'google.co.in', 'gmail.com', 'google', 'withgoogle.com', 'googleblog.com', 'googleusercontent.com', 'googleapis.com'] },
  { name: 'Facebook', words: ['facebook', 'meta'], domains: ['facebook.com', 'fb.com', 'meta.com', 'facebook.net'] },
  { name: 'Instagram', words: ['instagram'], domains: ['instagram.com', 'cdninstagram.com'] },
  { name: 'WhatsApp', words: ['whatsapp'], domains: ['whatsapp.com', 'whatsapp.net', 'wa.me'] },
  { name: 'Telegram', words: ['telegram'], domains: ['telegram.org', 'telegram.com', 'telegram.me', 't.me', 'telegram.dog'] },
  { name: 'Netflix', words: ['netflix'], domains: ['netflix.com', 'netflix.net'] },
  { name: 'LinkedIn', words: ['linkedin'], domains: ['linkedin.com', 'lnkd.in'] },
  { name: 'Coinbase', words: ['coinbase'], domains: ['coinbase.com', 'cb.com'] },
  { name: 'Binance', words: ['binance'], domains: ['binance.com', 'binance.us', 'binance.th', 'binance.org', 'bnbchain.org'] },
  { name: 'MetaMask', words: ['metamask'], domains: ['metamask.io'] },
  { name: 'Ledger', words: ['ledger'], domains: ['ledger.com'] },
  { name: 'Trezor', words: ['trezor'], domains: ['trezor.io'] },
  { name: 'Steam', words: ['steamcommunity', 'steampowered', 'steam'], domains: ['steamcommunity.com', 'steampowered.com', 'steamstatic.com'] },
  { name: 'Roblox', words: ['roblox'], domains: ['roblox.com', 'rbxcdn.com'] },
  { name: 'DHL', words: ['dhl'], domains: ['dhl.com', 'dhl.de', 'dhl'] },
  { name: 'FedEx', words: ['fedex'], domains: ['fedex.com'] },
  { name: 'USPS', words: ['usps'], domains: ['usps.com', 'usps.gov'] },
  { name: 'Wells Fargo', words: ['wellsfargo'], domains: ['wellsfargo.com'] },
  { name: 'Chase', words: ['chasebank'], domains: ['chase.com'] },
  { name: 'DocuSign', words: ['docusign'], domains: ['docusign.com', 'docusign.net'] },
];

/** Suffixes that only verified organisations can register under. */
export const VERIFIED_SUFFIXES = ['bank.in', 'fin.in', 'gov.in', 'nic.in', 'gov', 'mil', 'gov.uk'];
