"""Native transport for existing opaque user sessions; never accepts device Bearer tokens."""
from http.cookies import SimpleCookie

COOKIE = 'annha_session'


def session_token(connection):
    # A browser cookie always wins, so a header cannot bypass its CSRF context.
    cookie = connection.cookies.get(COOKIE)
    if cookie:
        return cookie
    scheme, _, token = connection.headers.get('authorization', '').partition(' ')
    return token if scheme.lower() == 'session' and token and len(token) <= 256 else None


def native_login_result(result, response, seconds):
    cookies = SimpleCookie()
    cookies.load(response.headers['set-cookie'])
    token = cookies[COOKIE].value
    del response.headers['set-cookie']
    response.headers['Cache-Control'] = 'no-store'
    return {**result, 'session_token': token, 'expires_in_seconds': seconds}
