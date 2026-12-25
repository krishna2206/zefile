// Package geoip turns an IP address into a human place — "Antananarivo,
// Analamanga" — for the sessions screen, reading a local MaxMind-format database
// entirely offline. There is never an outbound request: if no database is
// present, lookups return an empty Place and the interface simply shows no
// location. The database is optional; the published image ships one, a
// from-source build without it degrades gracefully.
package geoip

import (
	"net"
	"strings"

	"github.com/oschwald/maxminddb-golang"
)

// Locator resolves IP addresses to places. A zero Locator (no database) is
// valid and reports every lookup as unknown.
type Locator struct {
	db *maxminddb.Reader
}

// Place is where an address is. Its zero value means nowhere known.
type Place struct {
	// Name reads like "Antananarivo, Analamanga", or is the country alone when
	// nothing finer is known.
	Name string

	// Country is the ISO 3166-1 alpha-2 code, like "MG".
	Country string
}

// Open returns a Locator over the first database that opens among paths. When
// none do — the common no-database case — it returns a Locator whose lookups are
// all empty, so callers need no special-casing.
func Open(paths ...string) *Locator {
	for _, p := range paths {
		if p == "" {
			continue
		}
		if db, err := maxminddb.Open(p); err == nil {
			return &Locator{db: db}
		}
	}
	return &Locator{}
}

// Enabled reports whether a database is loaded.
func (l *Locator) Enabled() bool { return l != nil && l.db != nil }

// Lookup returns the place of an IP, or the zero Place when nothing is known —
// or when there is no database, or the address is private (a proxy hop that
// never geolocates).
func (l *Locator) Lookup(addr string) Place {
	if l == nil || l.db == nil {
		return Place{}
	}
	ip := net.ParseIP(strings.TrimSpace(addr))
	if ip == nil || ip.IsPrivate() || ip.IsLoopback() {
		return Place{}
	}

	var rec struct {
		City struct {
			Names map[string]string `maxminddb:"names"`
		} `maxminddb:"city"`
		Subdivisions []struct {
			Names map[string]string `maxminddb:"names"`
		} `maxminddb:"subdivisions"`
		Country struct {
			ISOCode string            `maxminddb:"iso_code"`
			Names   map[string]string `maxminddb:"names"`
		} `maxminddb:"country"`
	}
	if err := l.db.Lookup(ip, &rec); err != nil {
		return Place{}
	}

	city := rec.City.Names["en"]
	region := ""
	if len(rec.Subdivisions) > 0 {
		region = rec.Subdivisions[0].Names["en"]
	}

	parts := make([]string, 0, 2)
	if city != "" {
		parts = append(parts, city)
	}
	if region != "" && region != city {
		parts = append(parts, region)
	}
	place := Place{Name: strings.Join(parts, ", "), Country: rec.Country.ISOCode}
	if place.Name == "" {
		place.Name = rec.Country.Names["en"]
	}
	return place
}

// Close releases the database, if any.
func (l *Locator) Close() error {
	if l != nil && l.db != nil {
		return l.db.Close()
	}
	return nil
}
