// Package clientip works out which address a request really came from, for the
// sessions screen, the audit log, share accesses and login throttling.
//
// A forwarded header is only as good as whoever wrote it, so each one is
// believed solely when the hop before it is known to set it. That needs no
// configuration: a private peer is the signature of a reverse proxy, and
// Cloudflare publishes the addresses it connects from.
package clientip

import (
	"net"
	"net/http"
	"net/netip"
	"strings"
)

// cloudflareRanges are the addresses Cloudflare connects to origins from, as
// published at https://www.cloudflare.com/ips/. They change every few years at
// most; one missing here only means visitors arriving through it are recorded
// under Cloudflare's address instead of their own.
var cloudflareRanges = []netip.Prefix{
	netip.MustParsePrefix("173.245.48.0/20"),
	netip.MustParsePrefix("103.21.244.0/22"),
	netip.MustParsePrefix("103.22.200.0/22"),
	netip.MustParsePrefix("103.31.4.0/22"),
	netip.MustParsePrefix("141.101.64.0/18"),
	netip.MustParsePrefix("108.162.192.0/18"),
	netip.MustParsePrefix("190.93.240.0/20"),
	netip.MustParsePrefix("188.114.96.0/20"),
	netip.MustParsePrefix("197.234.240.0/22"),
	netip.MustParsePrefix("198.41.128.0/17"),
	netip.MustParsePrefix("162.158.0.0/15"),
	netip.MustParsePrefix("104.16.0.0/13"),
	netip.MustParsePrefix("104.24.0.0/14"),
	netip.MustParsePrefix("172.64.0.0/13"),
	netip.MustParsePrefix("131.0.72.0/22"),
	netip.MustParsePrefix("2400:cb00::/32"),
	netip.MustParsePrefix("2606:4700::/32"),
	netip.MustParsePrefix("2803:f800::/32"),
	netip.MustParsePrefix("2405:b500::/32"),
	netip.MustParsePrefix("2405:8100::/32"),
	netip.MustParsePrefix("2a06:98c0::/29"),
	netip.MustParsePrefix("2c0f:f248::/32"),
}

// FromRequest reports the address to record and to throttle against.
//
// It walks back from the connection one hop at a time. A private or loopback
// peer is a reverse proxy on the same trusted network, so the address it
// reports replaces its own. If the address reached that way belongs to
// Cloudflare, the visitor is the one Cloudflare names. Anyone else is the
// client, and whatever headers they sent are ignored: a client could forge them
// to spoof an address or slip past the login rate limit.
func FromRequest(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	addr, ok := parse(host)
	if !ok {
		return host
	}

	if addr.IsPrivate() || addr.IsLoopback() {
		if forwarded, ok := fromProxy(r.Header); ok {
			addr = forwarded
		}
	}
	if isCloudflare(addr) {
		if visitor, ok := parse(r.Header.Get("Cf-Connecting-Ip")); ok {
			addr = visitor
		}
	}
	return addr.String()
}

// fromProxy extracts the address a reverse proxy saw connect. It prefers
// X-Real-Ip, then the rightmost entry of X-Forwarded-For, which a client cannot
// forge past a single proxy: the proxy appends it after any spoofed values.
func fromProxy(h http.Header) (netip.Addr, bool) {
	if addr, ok := parse(h.Get("X-Real-Ip")); ok {
		return addr, true
	}
	hops := strings.Split(strings.Join(h.Values("X-Forwarded-For"), ","), ",")
	return parse(hops[len(hops)-1])
}

func isCloudflare(addr netip.Addr) bool {
	for _, prefix := range cloudflareRanges {
		if prefix.Contains(addr) {
			return true
		}
	}
	return false
}

// parse normalises an address so that one client always yields one string: an
// IPv4 address mapped into IPv6 is unwrapped and a zone is dropped.
func parse(s string) (netip.Addr, bool) {
	addr, err := netip.ParseAddr(strings.TrimSpace(s))
	if err != nil {
		return netip.Addr{}, false
	}
	return addr.Unmap().WithZone(""), true
}
