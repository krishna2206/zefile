package clientip

import (
	"net/http"
	"testing"
)

func TestFromRequest(t *testing.T) {
	cases := []struct {
		name    string
		remote  string
		headers map[string]string
		want    string
	}{
		{
			name:   "direct public connection uses the peer, ignores forwarded",
			remote: "153.67.85.202:51000",
			headers: map[string]string{
				"X-Forwarded-For":  "1.2.3.4",
				"X-Real-Ip":        "5.6.7.8",
				"Cf-Connecting-Ip": "9.9.9.9",
			},
			want: "153.67.85.202",
		},
		{
			name:    "behind a proxy, X-Real-Ip is the client",
			remote:  "10.0.1.175:40000",
			headers: map[string]string{"X-Real-Ip": "203.0.113.9"},
			want:    "203.0.113.9",
		},
		{
			name:    "behind a proxy, rightmost X-Forwarded-For wins over spoofed values",
			remote:  "10.0.1.175:40000",
			headers: map[string]string{"X-Forwarded-For": "9.9.9.9, 203.0.113.9"},
			want:    "203.0.113.9",
		},
		{
			name:    "proxy peer but no forwarded header falls back to the peer",
			remote:  "10.0.1.175:40000",
			headers: map[string]string{},
			want:    "10.0.1.175",
		},
		{
			name:   "behind Cloudflare and a proxy, the visitor is the client",
			remote: "10.0.1.175:40000",
			headers: map[string]string{
				"X-Real-Ip":        "197.234.242.90",
				"X-Forwarded-For":  "197.234.242.90",
				"Cf-Connecting-Ip": "129.222.109.11",
			},
			want: "129.222.109.11",
		},
		{
			name:   "behind Cloudflare and a proxy that only sets X-Forwarded-For",
			remote: "10.0.1.175:40000",
			headers: map[string]string{
				"X-Forwarded-For":  "129.222.109.11, 172.68.42.150",
				"Cf-Connecting-Ip": "129.222.109.11",
			},
			want: "129.222.109.11",
		},
		{
			name:   "behind Cloudflare, an IPv6 visitor is the client",
			remote: "10.0.1.175:40000",
			headers: map[string]string{
				"X-Real-Ip":        "2606:4700::6810:1",
				"Cf-Connecting-Ip": "2001:db8:825d:ce10::58e",
			},
			want: "2001:db8:825d:ce10::58e",
		},
		{
			name:    "Cloudflare connecting without a proxy in between",
			remote:  "104.22.45.16:40000",
			headers: map[string]string{"Cf-Connecting-Ip": "129.222.109.11"},
			want:    "129.222.109.11",
		},
		{
			name:   "bypassing Cloudflare, a forged Cf-Connecting-Ip is ignored",
			remote: "10.0.1.175:40000",
			headers: map[string]string{
				"X-Real-Ip":        "203.0.113.9",
				"Cf-Connecting-Ip": "129.222.109.11",
			},
			want: "203.0.113.9",
		},
		{
			name:   "an unreadable Cf-Connecting-Ip leaves the Cloudflare address",
			remote: "10.0.1.175:40000",
			headers: map[string]string{
				"X-Real-Ip":        "197.234.242.90",
				"Cf-Connecting-Ip": "not an address",
			},
			want: "197.234.242.90",
		},
		{
			name:    "an IPv4 peer mapped into IPv6 is still recognised as a proxy",
			remote:  "[::ffff:10.0.1.175]:40000",
			headers: map[string]string{"X-Real-Ip": "::ffff:203.0.113.9"},
			want:    "203.0.113.9",
		},
		{
			name:   "an unreadable peer is reported as it is",
			remote: "@",
			want:   "@",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := &http.Request{RemoteAddr: tc.remote, Header: http.Header{}}
			for k, v := range tc.headers {
				r.Header.Set(k, v)
			}
			if got := FromRequest(r); got != tc.want {
				t.Errorf("FromRequest = %q, want %q", got, tc.want)
			}
		})
	}
}

// A client that sends its own X-Forwarded-For line ahead of the proxy's must
// not have it read as the last hop.
func TestFromRequestReadsEveryForwardedLine(t *testing.T) {
	r := &http.Request{RemoteAddr: "10.0.1.175:40000", Header: http.Header{}}
	r.Header.Add("X-Forwarded-For", "9.9.9.9")
	r.Header.Add("X-Forwarded-For", "203.0.113.9")

	if got, want := FromRequest(r), "203.0.113.9"; got != want {
		t.Errorf("FromRequest = %q, want %q", got, want)
	}
}
