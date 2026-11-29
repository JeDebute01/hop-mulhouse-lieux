#!/bin/sh
# Fabrique la liste des lieux à partir d'un extrait OpenStreetMap (.osm.pbf).
#   tools/maj.sh alsace.osm.pbf lieux.json
set -e
src=$1
out=$2
dir=$(dirname "$0")
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

date=$(osmium fileinfo -g header.option.osmosis_replication_timestamp "$src" | cut -c1-10)
osmium extract --bbox 7.07,47.66,7.57,47.89 -o "$tmp/zone.osm.pbf" "$src"
osmium tags-filter -o "$tmp/lieux.opl" "$tmp/zone.osm.pbf" nwr/shop \
  nwr/amenity=toilets,pharmacy,atm,bank,restaurant,fast_food,cafe,bar,pub,ice_cream
node "$dir/places.mjs" "$tmp/lieux.opl" "$out" "$date"
