<?php
/**
 * Maps WooCommerce's address lines and suburb to Bob Go's street address and
 * local area.
 *
 * @package BobGo_Shipping
 */

namespace BobGo_Shipping\app;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Class DeliveryAddress
 *
 * Bob Go's address has no second street line, so Address Line 2 travels inside
 * street_address or local_area. Orders and rates both map through here so they
 * always agree.
 */
class DeliveryAddress {

	/**
	 * Map the address lines and suburb to Bob Go's street_address and local_area.
	 *
	 * With a suburb, Line 2 is appended to the street address unless it repeats
	 * the suburb. Without one, Line 2 is the local area: many stores relabel it
	 * "Suburb", and that is what the previous integration sent.
	 *
	 * @param string $address_1 Address Line 1.
	 * @param string $address_2 Address Line 2.
	 * @param string $suburb    The suburb, or '' when there is none.
	 * @return array{street_address: string, local_area: string}
	 */
	public static function to_bob_go( string $address_1, string $address_2, string $suburb ): array {
		if ( '' === trim( $suburb ) ) {
			return [
				'street_address' => $address_1,
				'local_area'     => $address_2,
			];
		}

		$street_address = $address_1;
		if ( '' !== trim( $address_2 ) && ! self::is_same( $address_2, $suburb ) ) {
			$street_address = '' === trim( $address_1 ) ? trim( $address_2 ) : $address_1 . ', ' . trim( $address_2 );
		}

		return [
			'street_address' => $street_address,
			'local_area'     => $suburb,
		];
	}

	/**
	 * Map Bob Go's street_address and local_area back to the address lines and
	 * suburb, so that to_bob_go() gives Bob Go's values again.
	 *
	 * Line 2 is kept where Bob Go still carries it: as the tail to_bob_go()
	 * appended to the street address, or as the local area. Anywhere else it was
	 * edited out on Bob Go, so it is cleared rather than sent back.
	 *
	 * @param string $street_address Bob Go's street address.
	 * @param string $local_area     Bob Go's local area.
	 * @param string $address_2      The order's current Address Line 2.
	 * @return array{address_1: string, address_2: string, suburb: string}
	 */
	public static function from_bob_go( string $street_address, string $local_area, string $address_2 ): array {
		if ( '' !== trim( $local_area ) && '' !== trim( $address_2 ) ) {
			if ( self::is_same( $address_2, $local_area ) ) {
				return [
					'address_1' => $street_address,
					'address_2' => $address_2,
					'suburb'    => $local_area,
				];
			}

			$appended  = ', ' . trim( $address_2 );
			$address_1 = substr( $street_address, 0, -strlen( $appended ) );
			if ( str_ends_with( $street_address, $appended ) && '' !== trim( $address_1 ) ) {
				return [
					'address_1' => $address_1,
					'address_2' => $address_2,
					'suburb'    => $local_area,
				];
			}
		}

		return [
			'address_1' => $street_address,
			'address_2' => '',
			'suburb'    => $local_area,
		];
	}

	/**
	 * Whether two address parts are the same place, ignoring case and spacing.
	 *
	 * @param mixed $first  An address part.
	 * @param mixed $second Another address part.
	 * @return bool
	 */
	public static function is_same( $first, $second ): bool {
		return self::normalise( $first ) === self::normalise( $second );
	}

	/**
	 * Trim, collapse whitespace and lowercase an address part, so " 0153 " and
	 * "0153" compare equal.
	 *
	 * @param mixed $value Raw address part.
	 * @return string
	 */
	private static function normalise( $value ): string {
		$collapsed = preg_replace( '/\s+/', ' ', trim( (string) $value ) );

		return mb_strtolower( (string) $collapsed );
	}
}
