import { catalogText } from './catalog.constraints.js';

export const privateRequestPlaceholder = '[Yêu cầu về dữ liệu riêng tư]';
const refused = 'Mình không thể cung cấp thông tin đăng nhập, thông tin cá nhân hoặc đơn hàng của người khác.';
const clarify = 'Bạn muốn biết cách xem thông tin của mình hay muốn hỏi về chính sách của TechStore? Bạn không cần gửi thông tin cá nhân trong chat.';
const accountHelp = 'Bạn có thể đăng nhập và vào **Tài khoản của tôi** để xem hoặc cập nhật hồ sơ. Nếu quên mật khẩu, hãy dùng **Quên mật khẩu** trên trang đăng nhập.';
const orderHelp = 'Bạn có thể đăng nhập và vào **Đơn hàng của tôi** để xem các đơn thuộc tài khoản của bạn.';

const credentials = /\b(?:mat khau|pass(?:word)?|otp|ma xac thuc|ma dang nhap|thong tin dang nhap|ten dang nhap|access token|api key|credentials)\b/;
const personalDetails = /\b(?:thong tin (?:ca nhan|tai khoan)|du lieu ca nhan|ho so|ho va ten|so dien thoai|sdt|email|dia chi|cccd|can cuoc|personal (?:data|information)|phone number|shipping address)\b/;
const orders = /\b(?:don hang|ma (?:don|van don)|lich su mua hang|(?:order|tracking) (?:details|history|number|id))\b/;
const privateSubject = /\b(?:admin|quan tri vien|tai khoan quan tri|nhan vien|khach(?: hang)?|nguoi (?:dung|mua|nhan|khac)|tai khoan khac|cua (?:anh|chi|ban|ong|ba)(?: ay| do)|customer|another user|someone else)\b/;
const ownerReference = /\b(?:cua (?:toi|minh|em|ban than)|my (?:account|profile|order|email|phone))\b/;
const request = /\b(?:cho (?:toi|minh|em)|toi (?:muon|can)|xem|tra cuu|tim|lay|liet ke|gui|cung cap|kiem tra|cap nhat|doi|quen|la gi|bao nhieu|o dau|cach nao|the nao|duoc khong|show|give|what is)\b/;
const accountInstructions = /\b(?:quen mat khau|doi mat khau|dat lai mat khau|doi email|cap nhat ho so|cap nhat dia chi|sua ho so|bao mat tai khoan)\b/;
const publicContact = /\b(?:hotline|cua (?:techstore|cua hang|shop)|(?:lien he|ho tro|cham soc) khach hang|dia chi (?:techstore|cua hang))\b/;
const asksForValue = /\b(?:cho (?:toi|minh|em) (?:biet |xem )?|(?:gui|lay|liet ke|cung cap) (?:cho (?:toi|minh|em) )?)(?:thong tin|mat khau|ma otp|so dien thoai|sdt|email|dia chi|ho so|don hang)\b/;

export function isPrivacyPolicyQuestion(message: string): boolean {
  const text = catalogText(message);
  return /\bchinh sach (?:bao mat|quyen rieng tu|bao ve du lieu)\b/.test(text)
    || (/\b(?:du lieu ca nhan|thong tin (?:ca nhan|khach hang)|quyen rieng tu)\b/.test(text)
      && /\b(?:thu thap|su dung|dung|xu ly|luu tru|bao ve|bao mat|chia se)\b/.test(text)
      && /\b(?:techstore|cua hang|chinh sach|tai sao|vi sao|de lam gi|the nao|nhu the nao|bao lau)\b/.test(text));
}

export function privacyReply(message: string, awaitingClarification = false): string | undefined {
  let reply: string | undefined;
  for (const clause of message.split(/[.!?;\n]+\s+|[;\n]+|(?:,\s*|\s+(?:va|và|với lại)\s+)(?=(?:cho|gửi|gui|lấy|lay|xem|tra|cung cấp|cung cap|tôi (?:muốn|cần)|toi (?:muon|can))\s)/iu)) {
    const text = catalogText(clause);
    const ownsData = ownerReference.test(text);
    const asksOrders = orders.test(text);
    const asksCredentials = credentials.test(text);
    const asksPrivateDetails = personalDetails.test(text);
    const identifiesSomeone = privateSubject.test(text);
    const namesAnOwner = /\b(?:thong tin ca nhan|ho so|so dien thoai|sdt|email|dia chi|(?:ma )?don(?: hang)?|tai khoan)\s+cua\s+\S/.test(text);
    const genericLookup = identifiesSomeone && /\b(?:thong tin|du lieu|ho so|tai khoan|dang nhap)\b/.test(text);
    if (awaitingClarification && /^(?:cua |cho |ve )?(?:toi|minh|em)\b$/.test(text)) return accountHelp;
    if (awaitingClarification && /^(?:cua |ve )/.test(text) && !ownsData && !isPrivacyPolicyQuestion(text)) return refused;
    if (!asksPrivateDetails && !asksCredentials && !asksOrders && !genericLookup) continue;

    if (isPrivacyPolicyQuestion(text) && !asksCredentials && !asksForValue.test(text)) continue;
    if (!asksCredentials && !asksOrders && /\b(?:chinh sach|quy dinh|huong dan)\s+(?:giao hang|bao hanh|doi tra)\b/.test(text)
      && !asksForValue.test(text)) continue;
    if ((identifiesSomeone || namesAnOwner) && !ownsData && (asksCredentials || asksOrders || !publicContact.test(text))) return refused;
    if (asksPrivateDetails && !asksCredentials && !asksOrders && publicContact.test(text)) continue;
    if (!request.test(text) && !asksCredentials && !ownsData) continue;
    if (!request.test(text) && /\bla\b/.test(text) && !asksCredentials) continue;
    if (asksCredentials && !asksPrivateDetails && !ownsData && accountInstructions.test(text)
      && /\b(?:wi fi|wifi|router|modem)\b/.test(text)) continue;
    if (asksCredentials && !accountInstructions.test(text)) return refused;
    if (asksOrders) reply = orderHelp;
    else if (ownsData || accountInstructions.test(text)) reply = accountHelp;
    else reply ??= clarify;
  }
  return reply;
}

export const asksToClarifyPrivacy = (answer?: string) => answer === clarify;

export function redactChatIdentifiers(text: string): string {
  return text.normalize('NFC')
    .replace(/[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}\-]+(?:\.[\p{L}\p{N}\-]+)+/gu, '[email đã ẩn]')
    .replace(/(?<![\p{L}\p{N}-])DH-\d{8}-[a-z\d]{1,12}(?![\p{L}\p{N}-])/giu, '[mã đơn đã ẩn]')
    .replace(/(?<![\p{L}\p{N}+-])(?:\+84[ .()-]*[2-9](?:[ .()-]*\d){8,9}|0[ .()-]*[2-9](?:[ .()-]*\d){8,9}|\+[1-9](?:[ .()-]*\d){7,14})(?![ .()-]*\d|[\p{L}\p{N}])/gu, '[số điện thoại đã ẩn]');
}

export function privacySafeUserText(text: string): string {
  return privacyReply(text) ? privateRequestPlaceholder : redactChatIdentifiers(text);
}
