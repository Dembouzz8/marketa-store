// Local guidance only. This does not impose a character-composition policy.
export function passwordStrength(password: string) {
  if (!password) return { score: 0, label: "Password strength" }
  const simple = password.toLowerCase().replace(/[013457@$!]/g, character =>
    ({ "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i" })[character] ?? character)
  const predictable = /(password|qwerty|letmein|welcome|admin|iloveyou|marketa|abcdef|123456|654321|asdfgh)/i.test(simple)
    || /(.)\1{3}/.test(password) || /^(.{1,4})\1+$/.test(password)
    || /^\d+$/.test(password)
  if (password.length < 8 || predictable) return { score: 1, label: "Weak" }
  const variety = new Set(password.toLowerCase()).size
  let score = 2
  if (password.length >= 12 && variety >= 7) score = 3
  if (password.length >= 16 && variety >= 10) score = 4
  return { score, label: ["", "Weak", "Fair", "Good", "Strong"][score] }
}
