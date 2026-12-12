// Danh sách chặn mật khẩu phổ biến (NIST SP 800-63B-4). Danh sách ngắn, nhúng sẵn; mở rộng bằng danh sách mật khẩu đã lộ khi có nguồn được duyệt.
export const COMMON_PASSWORDS: ReadonlySet<string> = new Set([
  '12345678', '123456789', '1234567890', '11111111', '00000000', '87654321', '12341234', '123123123', '1q2w3e4r', '1qaz2wsx',
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword', 'pass1234', 'matkhau123', 'matkhau1',
  'qwerty123', 'qwertyui', 'qwertyuiop', 'qwerty12', 'asdfghjk', 'asdfghjkl', 'zxcvbnm1', 'abc12345', 'abcd1234', 'abcdefgh',
  'iloveyou', 'iloveyou1', 'welcome1', 'welcome123', 'letmein1', 'admin123', 'admin1234', 'administrator', 'changeme', 'default1',
  'monkey123', 'dragon123', 'football1', 'baseball1', 'superman', 'trustno1', 'sunshine', 'princess', 'whatever', 'starwars',
  'vietnam123', 'saigon123', 'hanoi1234', 'anhyeuem', 'emyeuanh', 'yeuem123', 'vehicleops', 'vehicleops123', 'thuexe123', 'thuexe1234',
  '12345678a', 'a12345678', 'a1234567', 'aa123456', 'qq123456', 'zz123456', 'q1w2e3r4', 'q1w2e3r4t5', '123456aa', '123456ab',
  'demo@12345', 'test1234', 'test12345', 'testtest', 'user1234', 'login123', 'guest123', 'root1234', 'master123', 'shadow123',
]);
