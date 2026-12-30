//! Reads JSON. Small on purpose: the engine uses no outside packages.
#[derive(Debug, Clone, PartialEq)]
pub enum Json {
    Null,
    Bool(bool),
    Num(f64),
    Text(String),
    List(Vec<Json>),
    Map(Vec<(String, Json)>),
}
static NULL: Json = Json::Null;

impl Json {
    pub fn read(text: &str) -> Result<Json, String> {
        let mut r = Reader { s: text.as_bytes(), at: 0 };
        let v = r.value()?;
        r.space();
        if r.at == r.s.len() {
            Ok(v)
        } else {
            Err(format!("something is left over at {}", r.at))
        }
    }
    pub fn get(&self, key: &str) -> &Json {
        match self {
            Json::Map(m) => m.iter().find(|x| x.0 == key).map_or(&NULL, |x| &x.1),
            _ => &NULL,
        }
    }
    pub fn at(&self, i: usize) -> &Json {
        self.list().get(i).unwrap_or(&NULL)
    }
    pub fn list(&self) -> &[Json] {
        match self {
            Json::List(l) => l,
            _ => &[],
        }
    }
    pub fn map(&self) -> &[(String, Json)] {
        match self {
            Json::Map(m) => m,
            _ => &[],
        }
    }
    pub fn some(&self) -> Option<f64> {
        match self {
            Json::Num(x) => Some(*x),
            _ => None,
        }
    }
    /// A number that has to be there. A missing one becomes "not a number" and is found by the check after loading.
    pub fn num(&self) -> f64 {
        self.some().unwrap_or(f64::NAN)
    }
    pub fn int(&self) -> usize {
        self.some().map_or(usize::MAX, |x| x as usize)
    }
    pub fn text(&self) -> &str {
        match self {
            Json::Text(s) => s,
            _ => "",
        }
    }
}

struct Reader<'a> {
    s: &'a [u8],
    at: usize,
}
impl Reader<'_> {
    fn space(&mut self) {
        while self.s.get(self.at).is_some_and(|c| c.is_ascii_whitespace()) {
            self.at += 1;
        }
    }
    fn next(&mut self) -> Result<u8, String> {
        self.at += 1;
        self.s.get(self.at - 1).copied().ok_or("the text ends too early".into())
    }
    fn word(&mut self, w: &str, v: Json) -> Result<Json, String> {
        if self.s[self.at..].starts_with(w.as_bytes()) {
            self.at += w.len();
            Ok(v)
        } else {
            Err(format!("unknown word at {}", self.at))
        }
    }
    fn value(&mut self) -> Result<Json, String> {
        self.space();
        match self.s.get(self.at) {
            Some(b'{') => {
                let mut m = vec![];
                self.each(b'}', |r| {
                    r.space();
                    let k = r.string()?;
                    r.space();
                    if r.next()? != b':' {
                        return Err(format!("no colon at {}", r.at));
                    }
                    m.push((k, r.value()?));
                    Ok(())
                })?;
                Ok(Json::Map(m))
            }
            Some(b'[') => {
                let mut l = vec![];
                self.each(b']', |r| {
                    l.push(r.value()?);
                    Ok(())
                })?;
                Ok(Json::List(l))
            }
            Some(b'"') => Ok(Json::Text(self.string()?)),
            Some(b't') => self.word("true", Json::Bool(true)),
            Some(b'f') => self.word("false", Json::Bool(false)),
            Some(b'n') => self.word("null", Json::Null),
            Some(_) => {
                let from = self.at;
                while self.s.get(self.at).is_some_and(|c| matches!(c, b'0'..=b'9' | b'-' | b'+' | b'.' | b'e' | b'E')) {
                    self.at += 1;
                }
                std::str::from_utf8(&self.s[from..self.at])
                    .ok()
                    .and_then(|t| t.parse().ok())
                    .map(Json::Num)
                    .ok_or(format!("not a value at {from}"))
            }
            None => Err("the text ends too early".into()),
        }
    }
    fn each(&mut self, end: u8, mut one: impl FnMut(&mut Self) -> Result<(), String>) -> Result<(), String> {
        self.at += 1;
        self.space();
        if self.s.get(self.at) == Some(&end) {
            self.at += 1;
            return Ok(());
        }
        loop {
            one(self)?;
            self.space();
            match self.next()? {
                b',' => {}
                c if c == end => return Ok(()),
                _ => return Err(format!("no comma at {}", self.at)),
            }
        }
    }
    fn string(&mut self) -> Result<String, String> {
        if self.next()? != b'"' {
            return Err(format!("no text at {}", self.at));
        }
        let mut out = vec![];
        loop {
            match self.next()? {
                b'"' => return String::from_utf8(out).map_err(|e| e.to_string()),
                b'\\' => {
                    let c = match self.next()? {
                        b'n' => '\n',
                        b't' => '\t',
                        b'r' => '\r',
                        b'b' => '\u{8}',
                        b'f' => '\u{c}',
                        b'u' => {
                            let mut v = 0;
                            for _ in 0..4 {
                                v = v * 16 + (self.next()? as char).to_digit(16).ok_or("bad letter code")?;
                            }
                            char::from_u32(v).unwrap_or('\u{fffd}')
                        }
                        c => c as char,
                    };
                    out.extend(c.encode_utf8(&mut [0; 4]).as_bytes());
                }
                c => out.push(c),
            }
        }
    }
}
